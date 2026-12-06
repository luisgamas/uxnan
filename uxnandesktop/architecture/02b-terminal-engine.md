# Motor de Terminal y PTY — Uxnan Desktop ADE

> Documento de diseño del motor de terminal, gestión de pseudoterminales, sistema de layout (splits y tabs), ciclo de vida de sesiones, y control de agentes CLI.
> Extraído y expandido de la arquitectura general del ADE (secciones 3 y 6).
> Keyboard layer (§4.b): one router decides every key by where the focus is — terminal (per-action app/TUI policy, leader key, focus mode), editor, text field or app — and a native layer carries the global shortcuts into browser pages and the macOS menu bar.
> Fecha: 2026-06-05

---

## Tabla de Contenidos

1. [Emulación de Terminal](#1-emulación-de-terminal)
2. [Gestión de PTY (Backend Rust)](#2-gestión-de-pty-backend-rust)
3. [Árbol de Layout — Splits y Tabs](#3-árbol-de-layout--splits-y-tabs)
4. [Ciclo de Vida de una Sesión de Terminal](#4-ciclo-de-vida-de-una-sesión-de-terminal)
5. [Lanzamiento y Control de Agentes](#5-lanzamiento-y-control-de-agentes)
6. [Nota sobre Zellij/tmux como Alternativa](#6-nota-sobre-zellijtmux-como-alternativa)
7. [Módulos y Conexiones](#7-módulos-y-conexiones)

---

## 1. Emulación de Terminal

El área central del ADE es donde ocurre la interacción directa con los agentes. Para renderizar terminales completas dentro de una aplicación de escritorio construida con Tauri, se utiliza **xterm.js** ejecutándose en el webview.

### Renderizado con xterm.js

xterm.js renderiza la salida del proceso PTY con **WebGLAddon** dentro del webview de Tauri, la ruta acelerada recomendada por xterm y usada por VS Code. Se usa para las terminales que activan ligaduras, que se dibujan a través del *character joiner* del propio renderer WebGL (no del renderer DOM), de modo que los glifos siempre quedan alineados a la cuadrícula monoespaciada y la selección de texto con el mouse cae exactamente donde corresponde.

**Orden de carga (importante):** el addon de ligaduras se carga **antes** de activar WebGL. xterm hornea su *atlas de texturas de glifos* al activarse WebGL; si el *character joiner* de ligaduras se registra después, sus glifos ligados nunca llegan al atlas ya horneado y se dibujan **duplicados/fantasma** sobre su forma plana en TUIs con muchas ligaduras (p. ej. Codex CLI) — xterm #3303. Cargando ligaduras primero, el atlas se construye con las ligaduras resueltas desde el primer frame.

**Contexto GPU con presupuesto:** cada renderer WebGL mantiene su propio contexto GPU y WebView2/Chromium **limita los contextos WebGL vivos (~16)**. Como cada terminal permanece montada en todos los workspaces, uxnan adjunta WebGL **solo cuando el pane se muestra**. Al ocultarse, la terminal **conserva su renderer** mientras quepa en el presupuesto del modo de recursos (`hiddenTerminalRenderers`: 4 en Equilibrado, 6 en Rendimiento, 0 en Eficiente), y las que llevan más tiempo ocultas lo devuelven primero (`rendererHidden` en `src/lib/terminal/instances.ts`, dueño único de esa decisión). Devolverlo es explícito (`WEBGL_lose_context.loseContext()` + `canvas.width/height = 0`, porque en Windows/ANGLE un `dispose()` a secas no recupera el contexto de inmediato), así que los contextos vivos quedan acotados a los panes visibles más el presupuesto, sin importar cuántas terminales/worktrees haya abiertos. Volver a una terminal que conservó su renderer es un repintado; una que lo devolvió adjunta uno nuevo. Una terminal oculta sigue recibiendo su output en el buffer (no se pierde nada) y repinta al revelarse. Ante una pérdida de contexto GPU en WebView2 el addon se recupera vía `onContextLoss` reinstalando en el siguiente frame, salvo una **re-pérdida rápida** (señal de estar por encima del presupuesto de contextos): en ese caso se queda en DOM en vez de entrar en un bucle. El atlas de glifos **nunca** se limpia desde uxnan (xterm lo comparte entre terminales con la misma configuración y limpiarlo desde una corrompe a las demás). El *reveal* además **re-sincroniza el viewport** (`syncViewport`: re-mide el tamaño de celda ya visible y llama `viewport.syncScrollArea()` de xterm 6): mientras el pane estuvo oculto (caja `0×0`) el output que llegó creció el buffer pero el viewport quedó con un área de scroll obsoleta; el viewport de xterm 6 no tiene `ResizeObserver`, así que uxnan lo fuerza para alcanzar el inicio/fin verdadero de inmediato **sin mover la posición del usuario**. La visibilidad del pane la mantiene su `ResizeObserver`; el camino del output (que corre por cada fragmento de cada terminal, también las ocultas) la lee de ahí y **nunca mide el DOM**. DOM queda como fallback automático cuando WebGL no está disponible. Esto proporciona emulación de terminal completa:

- **Colores**: Soporte completo de colores ANSI (16 colores, 256 colores, true color 24-bit).
- **Legibilidad garantizada**: los valores por defecto de la terminal (texto, cursor y paleta ANSI) se derivan de la **luminancia del fondo ya resuelto**, no de la base del tema de la app — así un preset de terminal oscuro bajo un tema claro (o al revés) nunca hereda los colores de la base contraria y deja campos sin definir del mismo color que el fondo. Encima, xterm aplica un **suelo de contraste** (`minimumContrastRatio`) que levanta cualquier glifo demasiado cercano al fondo de su celda: **4.5** (WCAG AA) sobre fondo claro y **3.0** (AA texto grande) sobre fondo oscuro. Es la única defensa frente a colores que el ADE no controla — un TUI pintando gris de 24 bits sobre gris, o `ANSI black` sobre un fondo casi negro — y sobre fondo oscuro se mantiene en 3.0 a propósito, para no lavar los colores saturados de las paletas oscuras. Detalle en `../docs/theming.md` → *Terminal legibility*.
- **Cursor**: Movimiento, estilos (bloque, barra, underline), parpadeo configurable.
- **Scrollback**: Buffer de historial desplazable con scroll virtual para no degradar rendimiento en sesiones largas.
- **Selección y copiar/pegar**: Selección de texto con mouse, integración con el portapapeles del sistema operativo.
- **Secuencias de escape**: Soporte completo de secuencias VT100/VT220, xterm, y secuencias OSC (Operating System Command) que los agentes pueden emitir para reportar estado.
- **Protocolo de teclado moderno (Kitty / "CSI u")**: xterm.js no lo trae de fábrica, así que el ADE implementa la mitad del terminal en `src/lib/terminal/keyboardProtocol.ts`. Está **inactivo hasta que una app lo negocia** (vía `CSI ? u` / `CSI > u` / `CSI < u` / `CSI = u`, registradas con `registerCsiHandler`), de modo que el manejo de teclas existente no cambia. Activo, codifica las teclas como `CSI <code> ; <mods> [: <event>] u` y desambigua `Ctrl+I`/Tab, `Esc` y combinaciones `Ctrl`/`Alt`+letra; las teclas funcionales/de navegación caen a la codificación legacy de xterm (pendientes en `FOR-DEV.md`). En macOS, Option **compone** caracteres (`@` es ⌥Q en la distribución latinoamericana, ⌥2 en la española): una tecla así se envía como su texto, nunca como `Alt`+tecla; Option con ⌘ o ⌃, y Option+Enter, conservan su modificador. El scroll en pantalla alterna (rueda → flechas) lo provee xterm.js de forma nativa.

### Flujo Bidireccional

La comunicación entre el usuario y el proceso PTY sigue un flujo bidireccional completo que atraviesa todas las capas de la arquitectura:

```
Usuario teclea en terminal
        |
        v
    xterm.js (captura evento de teclado en el webview)
        |
        v
    invoke('pty_write', { ptyId, data })   ← Tauri command (frontend → backend)
        |
        v
    Backend Rust (PTY Manager)
        |
        v
    PTY stdin (se escribe al pseudoterminal)
        |
        v
    Proceso (shell o agente) procesa input
        |
        v
    PTY stdout (el proceso responde)
        |
        v
    Backend Rust (lee output async con Tokio)
        |
        v
    emit('pty:output:{id}', bytes)         ← Tauri event (backend → frontend)
        |
        v
    xterm.js (renderiza output con WebGLAddon)
```

**Diferencia clave con Electron**: En Tauri 2, se usan **Tauri commands** (`#[tauri::command]` en Rust, `invoke()` en JS) para request/response, y **Tauri events** (`emit()`/`listen()`) para streaming unidireccional. Los events de Tauri son más eficientes porque evitan el overhead de serializar respuestas completas, lo cual es ideal para streaming de bytes de PTY.

---

## 2. Gestión de PTY (Backend Rust)

### Crate portable-pty

La gestión de pseudoterminales se realiza en el backend Rust mediante la crate **`portable-pty`**, que proporciona una abstracción multiplataforma para crear y gestionar PTYs en **Windows, macOS y Linux**. Cada pane en la interfaz corresponde a un proceso PTY independiente.

### Responsabilidades del PTY Manager

El módulo PTY Manager en el backend Rust es responsable de:

- **Spawn**: Crear nuevos pseudoterminales con el shell configurado del usuario (bash, zsh, PowerShell) en el directorio del worktree correspondiente.
- **Write**: Escribir datos al stdin del PTY (input del usuario o comandos inyectados).
- **Resize**: Redimensionar el PTY cuando el usuario ajusta el tamaño de un pane (filas/columnas).
- **Close**: Cerrar el PTY de forma ordenada (SIGTERM → timeout → SIGKILL) y liberar recursos.

### Cada Pane = Un Proceso PTY Independiente

Cada pane visible en la interfaz mantiene su propio proceso PTY. Esto garantiza aislamiento total: 5 agentes en 5 panes corren literalmente en paralelo, sin interferencia. Cada pane tiene su propio scrollback y su propio historial.

### Instancias xterm persistentes (sin snapshot ni replay)

Cada PTY sigue ejecutándose en background aunque su tab esté oculto, y **el
scrollback vive una sola vez, de forma autoritativa, en el buffer del xterm del
frontend** (acotado a un scrollback **configurable** por el usuario — Settings →
Terminal, **20 000 líneas por defecto**, rango 1 000–200 000; ver
`src/lib/terminal/scrollback.ts`). El backend no retiene historial de output. Un
tope bajo dejaba caer silenciosamente el inicio de una sesión larga de un CLI
verboso (p. ej. Codex) — de ahí el default alto y la perilla.

> **Nota (solo Windows) — comandos bloqueados por Redirection Guard.** Un comando
> que atraviesa un *reparse point* "no confiable" (junctions de npm workspaces en
> `node_modules`, placeholders de OneDrive Files On-Demand) puede fallar **dentro**
> de una terminal de Uxnan con `os error 448` ("untrusted mount point") / `errno
> -4094`, aun cuando funciona en una terminal suelta: los procesos hijos de Uxnan
> heredan el enforcement de redirection-trust de Windows que una terminal estándar
> no aplica. Uxnan **no** sandboxea la shell (ver `pty.rs`) y **no** relaja la
> mitigación del SO; en su lugar **detecta** el fallo en la salida y **guía** al
> usuario (mueve el proyecto a una ruta local fuera de OneDrive) vía un toast único
> — `src/lib/terminal/windowsJunctionGuard.ts` + `docs/windows-junctions.md`. La
> alternativa estructural (spawnear los PTYs desde un proceso separado, fuera del
> host de WebView2) queda documentada como follow-up en `FOR-DEV.md`.

- **Una instancia xterm por tab, viva toda la vida del tab**: el frontend
  mantiene un registro de instancias por id (`src/lib/terminal/instances.ts`) —
  el modelo de VS Code. El componente Svelte (`Terminal.svelte`) es solo la
  *vista*: al montar **adopta** la instancia (re-parenta su elemento DOM al
  pane) y al desmontar la **aparca**; la instancia se destruye únicamente cuando
  el tab deja de existir en todos los workspaces.
- **Mover un tab a otra región** remonta el componente Svelte, pero el xterm
  (buffer, parser, addons, estado del protocolo de teclado, suscripciones a
  eventos PTY) sobrevive y solo se mueve su elemento (`appendChild` re-parenta el
  nodo). No se restaura ni se reproduce nada; las suscripciones `pty:output`
  viven en la instancia, así que ningún byte se pierde durante el movimiento.
- **Por qué no hay replay**: reproducir el stream crudo de bytes de una TUI a
  pantalla completa dentro de un xterm nuevo es incorrecto por construcción — un
  recorte puede empezar a mitad de secuencia de escape (desincroniza el parser),
  el replay compite con el output en vivo, y ConPTY descarta un resize al mismo
  tamaño, así que la TUI nunca repinta encima del daño. El mecanismo anterior
  (ring buffer de 256 KiB + `pty_snapshot`) se eliminó junto con el modelo de
  recrear-el-xterm que lo necesitaba.
- **Recarga del webview (dev/HMR)**: es el único caso en que `pty_create`
  devuelve `false` (PTY vivo sin xterm vivo). El frontend envía entonces un
  *nudge* de repintado — un resize que rebota el número de filas — para que la
  app en ejecución repinte su pantalla (ConPTY no tiene protocolo de reattach).

### Buscar, volver al final y citar en el chat

- **Buscar** (`findInPane`, Mod+F; fuera de macOS Ctrl+F sigue siendo de la
  shell salvo que la persona elija otra cosa): `@xterm/addon-search` vive en
  la **instancia** (sobrevive al re-parentado, como los demas addons) y marca
  todas las coincidencias con decoraciones de xterm (por eso la instancia se
  crea con `allowProposedApi`), hasta 1 000; la barra (`FindBar`, la misma del
  editor y del chat) busca mientras se escribe (90 ms), con mayusculas, palabra
  completa y regex, cuenta `n de N` y recorre con Enter / Shift+Enter. Los
  colores salen del tema de la terminal (su amarillo; los demas, ese amarillo
  fundido con el fondo).
- **Volver al final**: con el viewport por encima del final del buffer
  (`viewportY < baseY`; nunca en la pantalla alternativa de una TUI) aparece un
  boton que vuelve al final, marcado si llego salida debajo entretanto. Se lee
  en el siguiente frame tras un scroll o una escritura parseada, y nunca para
  un panel oculto.
- **Enviar seleccion al chat** (menu contextual y `sendSelectionToChat`,
  Mod+Shift+L): el texto seleccionado entra como bloque `text` cercado al final
  del borrador del chat usado mas recientemente en el mismo workspace (o de uno
  nuevo en la carpeta de la terminal), que pasa al frente
  (`terminals.sendSelectionToChat`). Texto plano: igual para todos los agentes.

### Ciclo de vida del workspace: dormir / despertar + scrollback entre sesiones

Complementando las instancias vivas, un workspace completo puede **dormirse**
(menú de la fila del worktree, o `Mod+Shift+Z` sobre el activo): cada terminal
serializa su **pantalla parseada** + últimas 1 000 líneas de scrollback con
`@xterm/addon-serialize` (celdas + atributos — nunca bytes crudos, así que no
existe el problema del replay), su PTY se cierra y su instancia xterm se
destruye; los tabs, splits y títulos permanecen. Despertar (automático al
activar el workspace, o con el botón del pane) re-lanza cada shell en su `cwd`
y reproduce el snapshot sobre un divisor tenue. Dormir con un agente `working`
exige confirmación explícita.

Los snapshots persisten en un sidecar `terminal-buffers.json` junto a
`state.json` (escritura atómica; comandos `term_buffers_get`/`term_buffers_set`;
clave = `sid` estable del tab, que sobrevive reinicios), escrito al dormir y al
cerrar la ventana — nunca en el hot path debounced del estado. Al arrancar, un
terminal restaurado reproduce la pantalla de su sesión anterior.

Además, el arranque **re-vincula** la sesión restaurada: se cargan primero los
worktrees y el workspace activo restaurado se selecciona por el mismo camino
que un clic del sidebar (git panel, watcher, contexto GitHub y lanzamiento de
agentes apuntan bien sin clics); las claves de workspaces cuyo folder ya no
existe se purgan, y las que sobreviven se re-escriben a la grafía canónica
(helper compartido `src/lib/pathid.ts`). Solo el workspace activo monta (y
lanza shells) al arrancar; los demás montan en su primera activación.

### Tauri Commands Registrados

El PTY Manager expone las siguientes operaciones como Tauri commands que el frontend puede invocar:

| Command | Descripción |
|---------|-------------|
| `pty_create` | Crea un nuevo pseudoterminal con shell configurado en un directorio específico. Devuelve `created` (`true` = sesión nueva; `false` = ya existía — solo ocurre cuando el webview se recargó sobre un backend vivo, y el frontend responde con el nudge de repintado) |
| `pty_write` | Escribe datos (input del usuario) al stdin del PTY |
| `pty_resize` | Ajusta las dimensiones (filas, columnas) del PTY |
| `pty_close` | Cierra el PTY de forma ordenada, matando el proceso asociado |

### Tauri Events Emitidos

Para el streaming de output (backend → frontend), se usan Tauri events:

| Event | Descripción |
|-------|-------------|
| `pty:output:{id}` | Emite los bytes de salida de un PTY específico. El `{id}` identifica el PTY para que el frontend enrute el output al componente xterm.js correcto. |

---

## 3. Árbol de Layout — Splits y Tabs

### 3.1 Modelo de Árbol Binario

El área central se organiza como un **árbol binario recursivo** de paneles. Esta estructura permite layouts flexibles y anidados:

```
TabGroup Layout (por worktree)
  +-- Split Horizontal
       +-- Hoja (TabGroup 1: Terminal con Claude Code)
       +-- Split Vertical
            +-- Hoja (TabGroup 2: Terminal con bash)
            +-- Hoja (TabGroup 3: Terminal con Codex)
```

Las características de este modelo son:

- **Recursivo**: Cada nodo del árbol es un split (horizontal o vertical) o una hoja.
- **Hojas con TabGroup**: Cada hoja del árbol contiene un **grupo de tabs** (TabGroup), no un pane individual. Esto permite que cada región del layout tenga su propia barra de tabs con múltiples tabs.
- **Tabs con contenido variado**: Cada tab dentro de un TabGroup puede contener un terminal, un editor, un visor de diff, o un navegador embebido.
- **Ratios ajustables**: Los splits tienen ratios de tamaño que el usuario puede ajustar arrastrando los drag handles entre regiones.

### 3.2 Dos Niveles de Splitting

Esto es importante y distingue al ADE de un terminal convencional. Existen dos niveles independientes de subdivisión:

#### Nivel 1: Splits de TabGroup (nivel alto)

Dividen el **área central** en regiones independientes, cada una con su propia barra de tabs. Esto permite ver terminales de diferentes propósitos lado a lado. Por ejemplo, un TabGroup para desarrollo a la izquierda y otro para pruebas a la derecha, cada uno con sus propios tabs.

#### Nivel 2: Splits de Pane dentro de un Tab (nivel bajo)

Dentro de un mismo **tab de terminal**, dividen el área en múltiples paneles PTY. Cada pane es un proceso PTY independiente. Esto es similar a los splits de Vim o tmux, pero operan dentro de un solo tab del TabGroup.

#### Ejemplo de Layout Complejo

La combinación de ambos niveles permite configuraciones sofisticadas:

```
+------------------------------------------+
| Tab: Claude Code  | Tab: Tests           |
|-------------------+----------------------|
| +-------+-------+ |                      |
| | Pane  | Pane  | | Pane único           |
| | (pty1)| (pty2)| | (pty3: npm test)     |
| |       |       | |                      |
| +-------+-------+ |                      |
+-------------------+----------------------+
  TabGroup 1 (split V)     TabGroup 2
         \________________________/
              Split Horizontal
```

En este ejemplo:
- Hay un **split horizontal de nivel alto** que divide el área central en dos TabGroups.
- **TabGroup 1** (izquierda) tiene un tab "Claude Code" que internamente tiene un **split vertical de nivel bajo** con dos panes PTY (pty1 y pty2).
- **TabGroup 2** (derecha) tiene un tab "Tests" con un solo pane (pty3 ejecutando `npm test`).

### 3.3 Tipos de Contenido por Tab

Cada tab en el área central puede contener distintos tipos de contenido:

| Tipo | Descripción |
|------|-------------|
| **Terminal con agente** | Proceso interactivo con detección de estado. El ADE monitorea si el agente está trabajando, esperando input, bloqueado o terminó, mediante secuencias OSC o heurísticas de título de terminal. |
| **Terminal shell puro** | Bash, zsh o PowerShell sin agente asociado. Para operaciones manuales del usuario (ejecutar comandos, inspeccionar archivos, etc.). |
| **Editor de archivos** | Utiliza **CodeMirror 6** para edición directa rápida de archivos dentro del ADE, sin necesidad de abrir un editor externo. **Implementado** como pestaña real (`FileEditor.svelte`), abierta desde el árbol de archivos. |
| **Visor de diff** | Para revisión inline de cambios. Permite al usuario ver los diffs que un agente ha producido sin salir del área central. **Implementado** como pestaña real (`DiffPane.svelte` + `DiffView.svelte`), abierta desde la lista de cambios. |
| **Navegador embebido** | Implementado como superficie del dock derecho; no es una pestaña central. |

> **Estado:** terminal, editor y diff son pestañas del mismo `TabGroup` (modelo
> `GroupTab` = `terminal | file | diff` en `terminals.svelte.ts`), por lo que
> admiten **splits mixtos** (terminal + editor lado a lado). El navegador integrado
> vive en el dock derecho (§4.2b), no en una pestaña central.

---

## 4. Ciclo de Vida de una Sesión de Terminal

Cada sesión de terminal con agente sigue un ciclo de vida completo de 10 pasos, desde la creación hasta la limpieza de recursos:

### Paso 1: Creación

El usuario crea un tab manualmente o el ADE lo crea automáticamente al abrir un worktree. Si el worktree tiene un agente predefinido, el ADE crea el tab de forma proactiva.

### Paso 2: Spawn del PTY

El backend Rust crea un pseudoterminal con `portable-pty` usando el shell configurado del usuario (bash, zsh, PowerShell), estableciendo como directorio de trabajo el directorio del worktree correspondiente.

### Paso 3: Conexión

El frontend Svelte conecta xterm.js al PTY vía Tauri events. La conexión es bidireccional:
- **Input del teclado** se envía al backend con `invoke('pty_write')` (Tauri command).
- **Output del PTY** se emite al frontend con `emit('pty:output:{id}')` (Tauri event).

> **Orden crítico — la respuesta al query de arranque.** En Windows, ConPTY/PowerShell
> emiten al arrancar un query de posición de cursor (DSR `ESC[6n`) y **se bloquean
> hasta que el terminal responde**; xterm genera esa respuesta y la entrega por
> `onData`. Por eso `onData` (que reenvía la respuesta al PTY con `pty_write`) se
> cablea al **crear la instancia** (`src/lib/terminal/instances.ts`), antes de que
> `pty_create` pueda correr: el query llega *mientras* aún se espera `pty_create`,
> así que un `onData` tardío perdería la respuesta y el shell quedaría colgado sin
> imprimir nunca su prompt (panel en blanco intermitente). Como ya no existe ningún
> replay de bytes, toda respuesta que xterm emite pertenece al shell vivo — no hace
> falta ninguna ventana de supresión.
>
> **Orden crítico — el grid del spawn.** El tamaño del PTY se sincroniza por un
> único camino libre de carreras (`requestPtyResize`): nunca se envía un
> `pty_resize` antes de que el PTY exista (las peticiones pre-spawn se guardan como
> *grid deseado* y se aplican al volver `pty_create`), un resize fallido nunca
> bloquea el reintento (resetea el grid conocido), y un pane visible hace el fit
> síncrono antes del spawn para que el PTY nazca con el grid real. Sin esto, un fit
> que se asienta mientras `pty_create` está en vuelo dejaba a ConPTY creyendo 80×24
> con el xterm en el tamaño real (prompt a media pantalla, filas encimadas).

### Paso 4: Lanzamiento del Agente

El usuario escribe el comando del agente (por ejemplo, `claude`) o el ADE lo lanza automáticamente si el worktree fue creado con un agente predefinido. El comando se inyecta directamente al stdin del PTY.

### Paso 5: Ejecución

El agente corre interactivamente dentro del PTY. El usuario puede escribir prompts, el agente responde, edita archivos, ejecuta comandos. Todo el flujo es visible en la terminal.

### Paso 6: Monitoreo

Secuencias **OSC** (Operating System Command) emitidas por el agente, o **heurísticas de título de terminal**, permiten al ADE detectar el estado del agente (working, waiting, blocked, done). Este estado se refleja en los indicadores visuales de la sidebar y la barra de tabs.

### Paso 7: Background

Si el usuario cambia de tab o de worktree, el PTY **sigue corriendo** en el backend Rust. No se mata el proceso. El output sigue fluyendo por `pty:output:{id}` hacia el xterm del tab — que permanece montado (oculto con `display:none`) y consume el stream hacia su propio buffer, la única copia retenida.

### Paso 8: Regreso al tab

Al volver al tab no hay nada que restaurar: el xterm ya contiene todo el output que el agente produjo mientras el usuario no miraba (el pane repinta a través de los píxeles ocultos y re-adjunta su renderer WebGL). Es literalmente la misma instancia viva, no una reconstrucción.

### Paso 9: Terminación

El usuario cierra el tab o el worktree. El backend envía **SIGTERM** al proceso del PTY, espera un **timeout configurable**, y luego envía **SIGKILL** si el proceso no responde. Esto garantiza una terminación ordenada cuando es posible y forzada cuando es necesario.

### Paso 10: Limpieza

Se liberan los recursos del PTY en Rust (drop automático del struct, que cierra file descriptors y libera memoria). Se actualiza el estado del **store reactivo de Svelte** para reflejar que el tab ya no existe. Opcionalmente, se guarda el **scrollback** de la sesión a disco para referencia futura.

### Salida del shell **no** pedida por el usuario (pestañas de agente)

`pty:exit:{id}` significa "el proceso del shell terminó", no "el usuario quiere
cerrar este panel", y en una pestaña de agente esas dos cosas se separan: **el
shell puede morir como daño colateral de que el agente salga**. Verificado contra
un PTY real (la misma `portable-pty` que usa el ADE): salir del TUI de OpenCode
con `/exit` se lleva por delante al shell padre en Windows de forma
**intermitente** — 5 de 13 corridas — y pasa igual con `cmd.exe` que con `pwsh`,
tanto invocando `opencode` como `opencode.cmd`, así que es el desmontaje de la
consola y no el shim `.ps1`. Destruir el tab ahí tiraba scrollback, punto de
reanudación de la conversación y sitio en el layout por algo que nadie pidió.

Regla (`terminals.handleShellExit`):

- **Terminal simple → se cierra**, como siempre: `exit` en un prompt *es* la
  petición de cerrar el panel.
- **Pestaña que alojó un agente → permanece.** Se marca `exited` (el aviso dentro
  del pane, con **Reiniciar** y **Cerrar**) y se limpia su `runCommand` de un solo
  uso, para que ningún remount posterior arranque en silencio una sesión de agente
  nueva. "Alojó un agente" se lee de `agentCommand`/`agentName` (lanzamiento de
  esta sesión) o de `agentSession` (persistido, así que un tab restaurado también
  cuenta).

**Reiniciar es *in situ*** (`respawnPty`): se cierra la sesión muerta en el
backend — `pty_create` es idempotente por id y reportaría el cadáver como "ya
existe" —, se devuelve la instancia a su estado pre-spawn y se levanta un PTY
nuevo **bajo el mismo xterm**, así que el scrollback que dejó el agente sigue ahí
encima del prompt nuevo. Si el tab tiene sesión reanudable, su comando de
`resume` se **pre-escribe sin ejecutar**: el usuario lo ve y decide.

---

## 4.b Keyboard layer (app shortcut vs TUI/agent, per focus)

One layer decides who gets every key the app can hear — `src/lib/keyboard/`
(the full guide is `docs/keyboard.md`):

- **Registry** (`actions.ts`): every action with its default chord **per
  platform** (`Mod` = ⌘ on macOS, Ctrl elsewhere; a `{ mac, other }` default
  where a platform already spends the natural chord), its **scope** (`global` —
  heard anywhere, including a browser page — or `focused` — acts on what has
  focus) and its **terminal policy** default (`app` = Uxnan wins in a focused
  terminal, `terminal` = the key goes to the TUI). The shell's chords are
  yielded: Ctrl+W delete-word, Ctrl+P history, Ctrl+S XOFF, Ctrl+J newline,
  Ctrl+B tmux prefix, Ctrl+K kill-line, Ctrl+O. On macOS an action bound
  through `Mod` wins by default (`defaultTerminalPolicy`): ⌘ never reaches a
  shell. Chords are canonical (`chords.ts`): Ctrl folds into `Mod` off macOS,
  modifiers in one order, and an Option/AltGr character reads as its key.
- **Router** (`router.ts`, pure): the focus context — `terminal` (xterm),
  `editor` (CodeMirror), `text` (an input, a textarea, contenteditable) or
  `app` — decides.
  - *Terminal* (xterm's `attachCustomKeyEventHandler`, before xterm acts): the
    focus-mode (passthrough) toggle always wins; after the **leader key** the
    next shortcut goes to Uxnan whatever its policy; in **focus mode** every key
    goes to the TUI; otherwise the action's policy (`AppSettings.terminalKeyPolicy`
    override, else the registry). A ⌘ chord left to the terminal on macOS is
    *claimed* (marked handled), so the menu bar cannot run it behind the
    terminal's back.
  - *Everywhere else* (the window's `keydown`): a key a focused widget already
    handled is left alone (the editor's keymap, a menu, a dialog); a text field
    or the editor keeps typing, caret movement, selection, deletion, undo/redo,
    select-all and the clipboard (so ⌘⇧Z redoes and ⌘⇧→ selects there); any
    other bound chord runs its action.
- **Dispatcher** (`run.ts` `runAppAction`): one place runs an action, whoever
  heard the key.
- **Native layer** (`src-tauri/src/keyboard.rs`, `menu.rs`): a browser page is
  a separate native webview whose keys never reach the UI, so the `global`
  actions are heard natively and sent back as `keyboard:action`: through the
  **macOS menu bar**, which carries the app's commands with the person's
  bindings (rebuilt when they or the language change, `keyboard_set_commands`)
  and whose key equivalents run only for a key the focused webview left
  unhandled; through the page's **WebView2 accelerator-key event** on Windows;
  and through its **GTK key-press** on Linux. The menu also moves Close Window to
  **⌘⇧W** (⌘W is the app's close-tab) and replaces Quit with one that closes the
  main window, so quitting takes the close path below.
- **Engine keys**: in release builds the main window has no web inspector
  (F12 / Ctrl+Shift+I) and, on Windows, WebView2's browser accelerator keys are
  off (F5/Ctrl+R would reload the UI, Ctrl+F/P find and print, Alt+← navigate) —
  a browser page keeps its own.
- **Closing**: every way of closing the window (its button, Alt+F4, ⌘Q, Close
  Window) goes through `CloseRequested`, which asks first when an agent is
  mid-turn or a file has unsaved edits (`closeGuard`), then flushes pending
  writes. A quit that bypasses the window (the Dock's Quit, logging out) still
  runs the backend teardown (`RunEvent::Exit`).

Configured in **Settings → Keyboard shortcuts** (the binding and the
Uxnan/TUI toggle per action, plus the leader key). The router, the chord model
and the native chord/key mapping are unit-tested (`src/lib/keyboard/*.test.ts`,
`keyboard.rs`, `menu.rs`).

### Inferencia de interrupción (fallback de `done`)

El mismo handler **observa sin consumir** `Ctrl+C` (SIGINT, sin selección) y el
doble-`Esc`: si el agente estaba `working` y tras ~1.5 s no llegó un `Stop` ni
output nuevo (el `lastUpdate` del hook no cambió), sintetiza `done + interrupted`
en el display (`agentStatus.synthesizeInterruptedDone`), respetando el done-gate de
subagentes (`02d`). Un hook real posterior siempre re-sincroniza. Cubre un turno
abortado por el usuario que el CLI no reporta por hook.

---

## 5. Lanzamiento y Control de Agentes

### 5.1 Flujo de Lanzamiento

El lanzamiento de un agente sigue un flujo de 6 pasos orquestado entre el frontend y el backend:

1. **El usuario crea un worktree** (o un tab nuevo dentro de un worktree existente).
2. **El ADE consulta si hay un agente predefinido** para el worktree. Esto se determina por la configuración del worktree almacenada en los metadatos (qué agente se seleccionó al crearlo).
3. **Si hay un agente predefinido**: se prepara el comando completo con sus **argumentos** y **variables de entorno** necesarias.
4. **Se crea el PTY** en el directorio del worktree. El backend Rust invoca `portable-pty` especificando el directorio de trabajo y el shell.
5. **Se inyecta el comando de startup** al PTY. El comando del agente se escribe al stdin del PTY como si el usuario lo hubiera tecleado.
6. **El agente arranca** y comienza a reportar estado. El ADE empieza a monitorear via hooks HTTP, secuencias OSC, o heurísticas de título.

#### Comandos rápidos del usuario (lanzador ⚡)

El mismo mecanismo de "comando de una sola vez" (paso 5) alimenta los **comandos rápidos** definidos por el usuario. Persistidos en `AppData.quickCommands` (comando `quick_commands_set`, `#[serde(default)]`), cada uno tiene un **scope** (global / project / worktree — podado al eliminar su proyecto/worktree, del lado frontend que conoce las rutas vivas). Se lanzan desde un menú **⚡** en la barra superior (slot fijo junto a min/max/close; atajo `openQuickCommands` → `Mod+Shift+P`) que separa los comandos del *worktree/proyecto activo* de los *globales*. Al ejecutar (`projects.runQuickCommand`) se sustituyen variables `{worktree}`/`{branch}`/`{repo}`/`{repoName}`/`{path}`, se resuelve el shell (un perfil de terminal) y el cwd, y se despacha a una **pestaña nueva** (`terminals.create` con `runCommand`) o a la **terminal enfocada** (`pty_write`), corriendo de inmediato o solo pre-escribiendo el comando — un flag `runCommandExecute` omite el Enter final para el modo "solo escribir".

### 5.2 Control del Agente

Una vez que el agente está ejecutándose, el usuario tiene varias opciones de control:

| Acción | Mecanismo | Descripción |
|--------|-----------|-------------|
| **Interrumpir** | `Ctrl+C` | Envía SIGINT al proceso del agente. Esto interrumpe la operación actual del agente sin matarlo. El agente puede manejar la señal y responder apropiadamente. |
| **Matar** | Cerrar el tab | Envía SIGTERM al proceso, espera un timeout configurable, luego SIGKILL si no responde. Esto termina el agente definitivamente. |
| **Relanzar** | Crear nuevo tab | Se crea un nuevo tab en el mismo worktree y se vuelve a ejecutar el comando del agente. Esto es útil cuando el agente falló o se necesita reiniciarlo con un prompt diferente. |
| **Prompt directo** | Escribir en terminal | El usuario escribe directamente en el terminal para enviar instrucciones al agente. El input va al stdin del PTY y el agente lo recibe como input interactivo. |

---

## 6. Nota sobre Zellij/tmux como Alternativa

En lugar de gestionar PTYs directamente desde Rust con `portable-pty`, existe la opción de delegar la multiplexación de terminales a un motor externo como **Zellij** (escrito en Rust, moderno) o **tmux** (ubicuo en Linux/macOS). El ADE lanzaría el multiplexor como subproceso y se comunicaría vía su API de socket/IPC para crear panes, enviar input y leer output.

### Tabla Comparativa

| Aspecto | PTY directo (portable-pty) | Zellij/tmux como backend |
|---------|---------------------------|--------------------------|
| **Portabilidad** | Windows + macOS + Linux | Solo macOS + Linux (Zellij no soporta Windows nativo) |
| **Control** | Total (splits, buffers, lifecycle en tu código) | Limitado a la API del multiplexor |
| **Complejidad** | Mayor (debes implementar buffer management, scrollback) | Menor (el multiplexor ya lo resuelve) |
| **Session persistence** | Debes implementar | Gratis (detach/reattach) |
| **Dependencia externa** | Ninguna (todo embebido) | Requiere Zellij/tmux instalado |

### Ventajas del Enfoque con Multiplexor

- **Zellij/tmux ya resuelven** splits, tabs, scrollback y session persistence.
- **Detach/reattach** es gratuito: las sesiones sobreviven reinicios del ADE.
- **Menor código** que mantener en el lado del ADE.

### Desventajas del Enfoque con Multiplexor

- **Dependencia externa**: El usuario necesita Zellij o tmux instalado.
- **Sin soporte Windows**: Zellij no tiene soporte nativo de Windows, lo que elimina uno de los tres sistemas operativos objetivo.
- **Control limitado**: El ADE queda restringido a lo que la API del multiplexor expone. Personalización del renderizado en el webview es más difícil.
- **Complejidad de instalación**: Añade un paso de setup para el usuario.

### Recomendación

Usar **`portable-pty` directo** para el MVP, priorizando máxima portabilidad (Windows + macOS + Linux). Evaluar **Zellij como backend alternativo** en fases futuras para usuarios de macOS/Linux que deseen session persistence avanzada o detach/reattach sin implementación propia.

---

## 7. Módulos y Conexiones

### Diagrama de Conexión entre Módulos

El siguiente diagrama muestra cómo se conectan los módulos internos del motor de terminal y layout para formar el sistema completo:

```
[Motor de Layout] <---> [Árbol de Splits/TabGroups]
       |                          |
       v                          v
[Gestor de Tabs]           [Gestor de Panes]
       |                          |
       v                          v
[Fábrica de Contenido]     [Conexión PTY <-> xterm]
  (terminal/editor/diff)         |
                                 v
                         [Backend Rust: PTY Manager]
                         (portable-pty + tokio)
                                 |
                                 v
                         [Shell/Agente CLI]
```

### Descripción de Cada Módulo

| Módulo | Capa | Responsabilidad |
|--------|------|-----------------|
| **Motor de Layout** | Frontend (Svelte) | Almacena y renderiza el árbol binario de splits con ratios ajustables. Usa estado reactivo de Svelte 5 (`$state`, `$derived`) para mantener la estructura del layout. Los drag handles permiten al usuario ajustar las proporciones entre regiones. |
| **Árbol de Splits/TabGroups** | Frontend (Svelte) | Estructura de datos del árbol binario recursivo. Cada nodo es un split (horizontal/vertical con ratio) o una hoja (TabGroup). Soporta operaciones de inserción, eliminación y reestructuración. |
| **Gestor de Tabs** | Frontend (Svelte) | Maneja la barra de tabs por cada TabGroup: crear nuevos tabs, cerrar tabs existentes, reordenar/mover tabs entre regiones con arrastre por **pointer events** (`elementFromPoint`), mantener el orden MRU (Most Recently Used) para el ciclo `Ctrl+Tab`. |
| **Gestor de Panes** | Frontend (Svelte) | Maneja los splits de nivel bajo (dentro de un tab). Crea y destruye panes, gestiona el árbol binario interno de cada tab de terminal, y comunica cambios de tamaño al backend para el resize del PTY. |
| **Fábrica de Contenido** | Frontend (Svelte) | Instancia el componente correcto según el tipo de tab: componente xterm.js para terminales, CodeMirror 6 para editores, componente de diff para visores, o webview para navegador embebido. |
| **Conexión PTY ↔ xterm** | Frontend + Backend | Establece el flujo bidireccional entre xterm.js (webview) y el PTY (backend Rust) vía Tauri commands (`invoke('pty_write')`) y Tauri events (`listen('pty:output:{id}')`). |
| **Backend Rust: PTY Manager** | Backend (Rust) | Vive en el backend Rust. Crea y destruye pseudoterminales con `portable-pty`. No retiene historial de output (el buffer del xterm del frontend es la única copia; ver "Instancias xterm persistentes"). Emite output vía Tauri events. Maneja el ciclo de vida completo de cada PTY (spawn, write, resize, close, kill). |
| **Shell/Agente CLI** | Proceso Externo | El proceso final que corre dentro del PTY: un shell interactivo (bash, zsh, PowerShell) o un agente CLI (Claude Code, Codex CLI, Aider, etc.) que el usuario o el ADE lanzó. |

### Flujos de Datos Críticos

1. **Usuario escribe en terminal** → xterm.js captura input → `invoke('pty_write')` → Backend Rust → PTY stdin → proceso responde → PTY stdout → Backend Rust → `emit('pty:output:{id}')` → xterm.js renderiza.

2. **Usuario crea split** → Motor de Layout inserta nodo en árbol → Gestor de Panes crea nuevo pane → Fábrica de Contenido instancia xterm.js → Conexión PTY solicita `pty_create` al backend → PTY Manager spawns nuevo PTY → flujo bidireccional establecido.

3. **Tab se oculta** → Backend Rust continúa leyendo PTY stdout y emitiendo `pty:output:{id}` → el xterm (siempre montado, oculto con `display:none`) sigue consumiendo el stream hacia su buffer, así que no se pierde output ni scrollback; el pane oculto libera su contexto WebGL y repinta al revelarse.

   - **Mover/reordenar tab** → arrastre con **pointer events** (no HTML5 drag-and-drop: el drag-drop nativo de Tauri, usado para soltar archivos en la terminal, lo bloquea dentro del WebView) → `terminals.moveTab(tabId, toGroupId, toIndex?)`. Dentro de la misma región solo reordena (sin remontar); cruzando regiones se remonta el componente Svelte pero la instancia xterm viva se re-parenta (registro `src/lib/terminal/instances.ts`) — sin restauración ni replay.
   - **Seleccionar / menú contextual del tab** → un **clic izquierdo** activa el tab (`terminals.setActiveTab`; un arrastre más allá del umbral lo reordena en su lugar). Un **clic derecho** solo **abre el menú contextual** del tab (renombrar · split · cerrar · cerrar todo) **sin cambiar el tab activo** — sus acciones apuntan al tab clicado por `id`, así que clic-derecho + Cerrar sobre un tab de fondo no salta primero a él. Seleccionar es exclusivo del clic izquierdo, uniforme en Windows/Linux/macOS. El mismo principio rige las pestañas `bits-ui` compartidas (panel derecho Files/Changes/History/GitHub, Settings, etc.): el wrapper `ui/tabs` usa `activationMode="manual"` por defecto, así que una pestaña se activa solo con clic/Enter/Espacio y **nunca por foco** — en Windows un clic derecho da foco al botón, y el modo "automatic" de bits-ui cambiaba de pestaña con ese foco.
   - **Atajos configurables** (Settings → Keyboard shortcuts, grupo "Terminal tabs & splits"): `cycleTabNext/Prev` → `terminals.cycleTab()` recorre los tabs de la región activa en orden MRU; `focusSplitNext/Prev` → `terminals.focusSplit()` mueve el foco entre regiones de split; `closeCenter` (Ctrl/⌘+W) cierra la pestaña activa (cualquier tipo) con confirmación de cambios sin guardar. Con una terminal enfocada los resuelve `Terminal.svelte` vía `matchAction` para que no lleguen al PTY.

4. **Tab se cierra** → Gestor de Tabs notifica → Conexión PTY invoca `pty_close` → Backend Rust envía SIGTERM → espera timeout → SIGKILL si necesario → recursos liberados (Rust drop) → store Svelte actualizado → scrollback guardado opcionalmente.
