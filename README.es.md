<p align="center">
  <img src="assets/logo.svg" alt="Logo de Uxnan" width="72" />
</p>

<h1 align="center">Uxnan</h1>

<p align="center">
  <sub><i>Uxnan: un nombre sin relación ni derivación de ningún producto existente.</i></sub>
</p>

<p align="center">
  <a href="https://github.com/luisgamas/uxnan/releases/latest"><img src="https://img.shields.io/github/v/release/luisgamas/uxnan?style=for-the-badge&label=release%20desktop&color=2ea44f" alt="Último release de escritorio" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licencia-MPL--2.0-2ea44f?style=for-the-badge" alt="Licencia MPL-2.0" /></a>
  <img src="https://img.shields.io/badge/plataformas-Windows_%C2%B7_macOS_%C2%B7_Linux_%C2%B7_Android-6e7681?style=for-the-badge" alt="Plataformas" />
</p>

<p align="center">
  <a href="README.md">Read in English</a> · Español
</p>

<p align="center">
  <b>Empiézalo en una terminal. Retómalo donde sea.</b><br />
  Un ecosistema para los agentes de codificación que ya usas: una sesión pasa de una terminal<br />
  a un chat y a tu teléfono sin empezar de nuevo.
</p>

<p align="center">
  <b>Uxnan Desktop</b> corre y revisa varios agentes de codificación CLI en paralelo, cada<br />
  uno en su propio git worktree, sin el costo de memoria de un IDE completo. <b>Uxnan<br />
  Mobile</b> se empareja con el <b>bridge de Uxnan</b>, un pequeño daemon cifrado en tu PC, para que<br />
  puedas revisar un agente, aprobar su siguiente paso o enviarle una nueva instrucción desde tu<br />
  teléfono, sea desde el otro lado del cuarto o desde el otro lado del mundo. Cada una funciona<br />
  sola: Desktop no necesita nada más, y Mobile solo necesita el bridge. Cuando se encuentran,<br />
  convergen: proyectos, conversaciones y ajustes son los mismos en ambas, aunque una haya<br />
  estado sin conexión.
</p>

<p align="center">
  <a href="https://github.com/luisgamas/uxnan/releases/latest">
    <img src="https://img.shields.io/badge/Descargar-Uxnan_Desktop-24292e?style=for-the-badge&logo=github&logoColor=white" alt="Descargar Uxnan Desktop" />
  </a>
  <a href="https://sink.gamas.workers.dev/uxnan-android">
    <img src="https://img.shields.io/badge/Obtener-Uxnan_Mobile-01875f?style=for-the-badge&logo=googleplay&logoColor=white" alt="Obtener Uxnan Mobile en Google Play" />
  </a>
</p>

<p align="center">
  <img src="assets/uxnan-ecosystem.png" alt="Uxnan Desktop con Claude Code en una terminal junto al navegador integrado, al lado de Uxnan Mobile mostrando una conversación de OpenCode con su registro de trabajo y los agentes que puede iniciar; un acercamiento muestra los pasos de un chat mientras se ejecutan" width="960" />
</p>

## Cómo se siente usarlo

<table>
<tr>
<td width="46%" valign="top">

### Empiézalo en una terminal, retómalo donde sea
La sesión de un agente no está atada al lugar donde empezó. Corre Claude Code en una terminal del desktop y luego **Continuar como chat** cuando prefieras leer en vez de desplazarte: Uxnan cierra el agente ahí (una señal a su proceso, nunca teclas) y el chat sigue con su historial. **Abrir en terminal** la regresa. En tu teléfono, una sesión que sigue abierta en una terminal de la PC lo indica, y **Continuar aquí** le pide a la PC que te la pase en cuanto el agente esté libre. El catálogo de conversaciones también lista las sesiones que tus agentes tuvieron en esa carpeta (un chat nuevo solo dice cuántas hay), desde una terminal, su propia app u otra superficie, para que retomes cualquiera. Un solo escritor a la vez, y el agente conserva su memoria cuando el bridge se reinicia.

[Terminal ⇄ chat →](uxnandesktop/docs/chat.md#from-a-terminal-to-a-chat-and-back)

</td>
<td width="54%" valign="top">

<p align="center"><img src="assets/uxnan-continue-here.png" alt="Uxnan Mobile mostrando una sesión de Claude Code iniciada en una terminal del desktop, con su historial, un registro de trabajo y el aviso: esta conversación está abierta en una terminal de la PC, Continuar aquí" width="260" /></p>

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Una conversación, en tu desktop y en tu teléfono
Un chat corre en el bridge de Uxnan, así que el desktop y el teléfono muestran la misma conversación, en vivo: cada paso que da el agente y cada respuesta mientras se escribe. Envía desde cualquiera de los dos: el otro lo ve al instante, y ninguno necesita al otro para seguir funcionando.

[Chat →](uxnandesktop/docs/chat.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/chat-desktop-mobile.gif" alt="Un chat de Claude Code respondido en vivo en Uxnan Desktop y Uxnan Mobile a la vez, y continuado desde el teléfono" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Agentes que trabajan juntos
Cualquier agente que Uxnan ejecuta puede manejar Uxnan mismo con `uxnan-cli` o sus herramientas MCP, sin instalar nada más. Aquí Claude Code le pasa una tarea a OpenCode como chat, espera y lee su respuesta.

[Superficie de control: CLI y MCP →](uxnandesktop/docs/control-api.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/agents-together.gif" alt="Claude Code abriendo un chat con OpenCode mediante uxnan-cli, OpenCode buscando en el repositorio y Claude Code resumiendo su respuesta" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Un navegador real que tus agentes pueden usar
Cada espacio de trabajo tiene su propio navegador junto a sus terminales. Un agente abre ahí tu app, hace scroll, pulsa y la lee: la misma página que ves tú.

[Navegador →](uxnandesktop/docs/browser.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/real-browser.gif" alt="Claude Code abriendo un sitio local en el navegador de Uxnan, bajando a una sección y pulsando hasta GitHub" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Lanza cualquier agente en su propio worktree
Uxnan Desktop es terminal-céntrico, así que corre cualquier agente CLI: elige uno del catálogo (Claude Code, Codex, OpenCode, Pi, Grok, Antigravity, Zero) o registra cualquier otro a mano, y cae directo en una terminal aislada corriendo su propio binario oficial, bajo tu propia cuenta. Sin API keys, sin SDKs.

[Lanzamiento y configuración de agentes →](uxnandesktop/docs/agent-launch.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/one-click-launch.gif" alt="Eligiendo Claude Code en el menú de nueva pestaña y lanzándolo en una terminal del worktree" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Arrastra un archivo directo a la terminal
Arrastra cualquier archivo o carpeta del árbol sobre una terminal y su ruta se escribe ahí —entre comillas si lo necesita— así un agente nunca tiene que adivinar una ruta, y tú tampoco.

[Git, worktrees y el árbol de archivos →](uxnandesktop/architecture/02c-git-worktrees.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/drag-file.gif" alt="Arrastrando AGENTS.md del árbol de archivos a una terminal, que escribe su ruta en un comando wc -l" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Abre un PR sin salir de tu terminal
Haz push, elige `base ← head`, y crea el PR: uxnan lee las reglas de rama reales del repositorio y solo te ofrece los métodos de merge que en verdad tienes permitido usar.

[GitHub y GitLab →](uxnandesktop/docs/source-providers.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/create-pr.gif" alt="Llenando el título, la descripción y el interruptor de borrador de un pull request desde el dock de GitHub" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Lee tu historial como un grafo
Un carril de grafo de ramas corre junto al log de commits: haz clic en un commit para expandir sus archivos modificados, haz clic en un archivo para abrir solo esa porción del diff en vez de un blob gigante.

[Git, worktrees y diffs →](uxnandesktop/architecture/02c-git-worktrees.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/history-graph.gif" alt="Expandiendo un commit en el historial con grafo de ramas y abriendo el diff de un archivo lado a lado" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Crea un worktree aislado en segundos
Rama nueva, rama existente, o una ubicación personalizada: cada tarea obtiene su propio worktree y su propio agente, así nada choca con lo que ya tienes corriendo.

[Creación de worktrees →](uxnandesktop/architecture/02c-git-worktrees.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/create-worktree.gif" alt="Creando un worktree en una rama nueva desde el diálogo New worktree y encontrándolo en el sidebar" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Conoce tu cuota antes de que se acabe
Uso de sesión, semanal y mensual, plan, reinicios y crédito para Codex, Claude, Copilot, Grok, Antigravity y OpenCode, preguntado al propio CLI de cada proveedor: Uxnan no lee ninguna credencial, nunca un token, una key pegada ni una cookie.

[Estadísticas de uso por proveedor →](uxnandesktop/docs/providers.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/provider-usage.gif" alt="Abriendo el panel de uso de proveedores desde la barra de estado y luego los ajustes de Providers" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Revisa PRs, issues y CI en pantalla completa
Abre los pull o merge requests, issues y CI de un proyecto —en GitHub o GitLab, también autoalojado— en una vista enfocada que reemplaza el panel central: aprueba, haz merge, comenta o vuelve a correr un check sin cambiar de app.

[GitHub y GitLab →](uxnandesktop/docs/source-providers.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/ci-pr-fullscreen.gif" alt="Abriendo un pull request desde el dock, luego sus checks de CI y sus archivos cambiados" width="440" />

</td>
</tr>
<tr>
<td width="46%" valign="top">

### Mira a los subagentes trabajar bajo su padre
Un subagente de Claude Code, Codex, Grok u OpenCode aparece en vivo como una fila anidada bajo el agente que lo generó —con su tipo y en qué está trabajando—, y el padre no marca "Listo" mientras un hijo sigue trabajando.

[Hooks de agentes y estados precisos →](uxnandesktop/docs/agent-hooks.md)

</td>
<td width="54%" valign="top">

<img src="assets/shorts/agent-subagents.gif" alt="Claude Code lanzando dos subagentes Explore que aparecen anidados bajo él en el sidebar" width="440" />

</td>
</tr>
</table>

## También incluye

- **Pets**: un compañero animado opcional que refleja lo que están haciendo tus agentes y te lleva a la terminal correcta con un clic. [docs →](uxnandesktop/docs/pets.md)
- **Automations**: corridas multi-agente recurrentes que se disparan con su propio horario, registradas con el scheduler de tu propio sistema operativo, y funcionan incluso con uxnan cerrado. [docs →](uxnandesktop/docs/automations.md)
- **Una huella medida, no adivinada**: el modo de recursos (Eficiente / Balanceado / Rendimiento) gobierna el trabajo en segundo plano, y la cifra contra la que se ajusta está medida: **~250 MB** de memoria privada en Windows 11 (WebView2 150, build release). [modo de recursos →](uxnandesktop/docs/resource-mode.md) · [método del benchmark →](uxnandesktop/docs/resource-benchmarks.md)
- **Quick commands**: comandos de shell acotados a un proyecto o worktree, con variables de sustitución, lanzados desde un atajo en la barra superior. [detalles →](uxnandesktop/README.md)
- **Duerme, despierta, y sigue donde lo dejaste**: las terminales de un workspace inactivo (scrollback incluido) vuelven exactamente como las dejaste, y las sesiones CLI de los agentes se auto-resumen. [motor de terminal →](uxnandesktop/architecture/02b-terminal-engine.md)
- **Orquestación multi-agente**: difunde un mensaje a varios agentes a la vez, o encadénalos en una corrida durable con aprobaciones y reintentos. [docs →](uxnandesktop/docs/orchestration.md)
- **Una interfaz completamente traducida**: cada pantalla en inglés y español, no solo un puñado de textos. [i18n →](uxnandesktop/docs/i18n.md)
- **Auto-actualizaciones dentro de la app**: canales estable y nightly, descargados en segundo plano, instalados solo cuando tus agentes están inactivos. [docs →](uxnandesktop/docs/updates.md)

## Funciona con cualquier agente CLI

Uxnan Desktop es terminal-céntrico: si corre en una terminal, corre en uxnan.
Agrega cualquier CLI como agente personalizado y se lanza como cualquier otro,
sin trabajo de integración de por medio. Los **22 de abajo reportan estado
preciso de fábrica**: working / blocked / waiting / done conforme ocurre, más
auto-resume de sesión, descubrimiento de modelos en vivo y knobs de ejecución
por agente.

<p align="center">
  <kbd><img src="assets/agents/claudecode.svg" width="22" valign="middle" alt="" /> Claude Code</kbd>
  <kbd><picture><source media="(prefers-color-scheme: dark)" srcset="assets/agents/codex-on-dark.svg" /><img src="assets/agents/codex.svg" width="22" valign="middle" alt="" /></picture> Codex</kbd>
  <kbd><img src="assets/agents/opencode.png" width="22" valign="middle" alt="" /> OpenCode</kbd>
  <kbd><img src="assets/agents/cursor.png" width="22" valign="middle" alt="" /> Cursor</kbd>
  <kbd><img src="assets/agents/copilot.png" width="22" valign="middle" alt="" /> GitHub Copilot</kbd>
  <kbd><img src="assets/agents/droid.png" width="22" valign="middle" alt="" /> Droid</kbd>
  <kbd><img src="assets/agents/grok.png" width="22" valign="middle" alt="" /> Grok</kbd>
  <kbd><img src="assets/agents/amp.png" width="22" valign="middle" alt="" /> Amp</kbd>
  <kbd><img src="assets/agents/goose.png" width="22" valign="middle" alt="" /> Goose</kbd>
  <kbd><img src="assets/agents/qwen.png" width="22" valign="middle" alt="" /> Qwen Code</kbd>
  <kbd><img src="assets/agents/kiro.png" width="22" valign="middle" alt="" /> Kiro</kbd>
  <kbd><img src="assets/agents/auggie.png" width="22" valign="middle" alt="" /> Auggie</kbd>
  <kbd><img src="assets/agents/devin.png" width="22" valign="middle" alt="" /> Devin</kbd>
  <kbd><img src="assets/agents/kimi.png" width="22" valign="middle" alt="" /> Kimi</kbd>
  <kbd><img src="assets/agents/kilocode.png" width="22" valign="middle" alt="" /> Kilo Code</kbd>
  <kbd><img src="assets/agents/mimo.png" width="22" valign="middle" alt="" /> MiMo Code</kbd>
  <kbd><img src="assets/agents/commandcode.png" width="22" valign="middle" alt="" /> Command Code</kbd>
  <kbd><picture><source media="(prefers-color-scheme: dark)" srcset="assets/agents/openclaude-on-dark.svg" /><img src="assets/agents/openclaude.svg" width="22" valign="middle" alt="" /></picture> OpenClaude</kbd>
  <kbd><img src="assets/agents/pi.png" width="22" valign="middle" alt="" /> Pi</kbd>
  <kbd><img src="assets/agents/omp.png" width="22" valign="middle" alt="" /> OMP</kbd>
  <kbd><img src="assets/agents/zero.svg" width="22" valign="middle" alt="" /> Zero</kbd>
  <kbd><img src="assets/agents/antigravity.png" width="22" valign="middle" alt="" /> Antigravity</kbd><sup>*</sup>
</p>

<p align="center">
  <sub>*La integración de Antigravity es parcial: su CLI headless no tiene un canal de aprobación en vivo, así que corre de forma autónoma o en modo plan.<br />
  Zero no expone hooks; su estado se lee de la sesión que escribe en disco.</sub>
</p>

Estos nueve también están en el catálogo. Se lanzan, corren y muestran un
indicador de working / idle como cualquier otro; su CLI simplemente no expone
forma de decir que un turno **terminó**, así que uxnan no afirma un estado
preciso que no puede conocer. Apunta uno al wrapper incluido y obtienes
`working` al lanzar y `done` al salir.

<p align="center">
  <kbd><img src="assets/agents/aider.png" width="22" valign="middle" alt="" /> Aider</kbd>
  <kbd><img src="assets/agents/cline.png" width="22" valign="middle" alt="" /> Cline</kbd>
  <kbd><img src="assets/agents/continue.png" width="22" valign="middle" alt="" /> Continue</kbd>
  <kbd><img src="assets/agents/crush.png" width="22" valign="middle" alt="" /> Crush</kbd>
  <kbd><img src="assets/agents/codebuff.png" width="22" valign="middle" alt="" /> Codebuff</kbd>
  <kbd><img src="assets/agents/mistralvibe.png" width="22" valign="middle" alt="" /> Mistral Vibe</kbd>
  <kbd><img src="assets/agents/rovo.png" width="22" valign="middle" alt="" /> Rovo Dev</kbd>
  <kbd><img src="assets/agents/autohand.png" width="22" valign="middle" alt="" /> Autohand</kbd>
  <kbd><img src="assets/agents/ante.png" width="22" valign="middle" alt="" /> Ante</kbd>
  <kbd>+ any CLI agent</kbd>
</p>

<p align="center">
  <sub>¿Usas alguno de estos? Si su CLI incorpora hooks, cablearlo es una sola fila de tabla:<br />
  mira <a href="uxnandesktop/docs/agent-hooks.md">agent hooks</a> y manda un pull request.</sub>
</p>

<p align="center">
  Cada uno corre como el CLI local oficial de su proveedor, bajo la cuenta o suscripción<br />
  con la que ya iniciaste sesión: uxnan no llama a ninguna API de proveedor, no guarda<br />
  una key ni integra un SDK. Solo maneja la terminal, tal como lo harías tú.<br />
  <b>Siete de ellos, Claude Code, Codex, OpenCode, Pi, Grok, Antigravity y Zero, también corren como chats: en Uxnan Desktop y desde tu teléfono.</b>
</p>

---

## Uxnan Mobile: tus agentes, en tu bolsillo

<!-- image added manually by the maintainer -->
<p align="center">
  <img src="assets/uxnan-mobile.png" alt="Uxnan Mobile: la PC con la que se empareja, las conversaciones de un proyecto, una conversación nueva que ofrece continuar una sesión de esta carpeta, una sesión retenida por una terminal de la PC con Continuar aquí, y una respuesta terminada con su registro de trabajo" width="960" />
</p>

Es un cliente real, no una página de estado: las conversaciones llevan un
**nombre que escribió el agente** en vez de las primeras palabras que tecleaste,
**llegan en vivo**
y sobreviven a navegar fuera y volver, una **cola de mensajes** te deja enviar
seguimientos mientras un agente sigue trabajando — y le llegan *en pleno turno*,
sin detenerlo, en los agentes cuya CLI lo permite —, puedes adjuntar **imágenes**,
elegir el **agente y el modelo** por conversación, revisar y hacer stage de un
**diff de Git**, y recibir una **notificación push** en cuanto un agente termina,
todo sobre el mismo canal cifrado de extremo a extremo que habla el bridge. Una
conversación nueva también puede **continuar una sesión de su carpeta**, una que
tus agentes tuvieron en una terminal o en su propia app, y una conversación
abierta en una terminal de la PC ofrece **Continuar aquí**. Mobile ofrece los
siete agentes activos de arriba.

**Estado: Android está alpha-ready.** iOS ya está escrito pero aún no se publica,
espera assets de desarrollador de Apple que el proyecto todavía no tiene.

### Cómo se conecta

Uxnan Mobile se empareja con **`uxnan-bridge`**, un pequeño daemon que corre en
tu PC por su cuenta, así que no necesitas tener Desktop instalado para usar
Mobile, ni al revés. **Uxnan Desktop trae el bridge incluido** — y el Node con
el que corre — y lo deja como tu servicio en su primer arranque (o usa uno que
ya hayas instalado); su recorrido de bienvenida activa tus agentes y muestra el
QR de emparejamiento. Sin Desktop, instala el bridge tú mismo:

```bash
npm install -g uxnan-bridge
uxnan-bridge start
```

Eso levanta el daemon e imprime el QR de emparejamiento ahí mismo, en la
terminal. Escanéalo desde la app (o escribe el código corto que imprime) y quedas
emparejado. El teléfono se conecta **directo** por tu LAN o Tailscale primero.
Para llegar a tu PC desde cualquier otra red sin VPN, el bridge puede desplegar
**tu propio relay** en tu cuenta gratuita de Cloudflare (`uxnan-bridge relay
setup`); uxnan no hospeda nada. Sea cual sea la ruta, cada byte va sellado de
extremo a extremo antes de salir de tu teléfono. Cómo elegir:
**[conectar tu teléfono](docs/connecting.md)** (en inglés); configuración
completa en **[bridge/README.md](bridge/README.md)**.

---

## Instalación

### Uxnan Desktop

Descarga el último release para tu plataforma desde
**[GitHub Releases](https://github.com/luisgamas/uxnan/releases/latest)**:

| Plataforma | Qué descargar |
|---|---|
| Windows | el `.msi`, o el instalador NSIS `_x64-setup.exe` |
| macOS *(experimental, sin firma)* | `_x64.dmg` (Intel) o `_aarch64.dmg` (Apple Silicon) |
| Linux | `.deb`, `.AppImage`, o `.rpm` — glibc 2.35 o superior (Ubuntu 22.04, Debian 12 y posteriores) |

Aviso honesto: los instaladores de Windows todavía no están firmados, así que
SmartScreen avisará en el primer arranque (**Más información → Ejecutar de todas
formas**), y las builds de macOS están sin firmar ni notarizar, así que Gatekeeper
las bloquea hasta que autorizas la app una vez a mano. Ve la
**[guía de instalación en macOS](uxnandesktop/docs/install-macos.md)**. Es el
estado normal de un proyecto alpha sin certificado de firma pagado todavía, no
una señal de que algo está mal. ¿Prefieres compilarla tú mismo? Ve
**[compilar desde el código fuente](uxnandesktop/docs/build.md)**.

### Uxnan Mobile

<p>
  <a href="https://sink.gamas.workers.dev/uxnan-android">
    <img alt="Disponible en Google Play" src="https://play.google.com/intl/es-419_us/badges/static/images/badges/es-419_badge_web_generic.png" height="64" />
  </a>
</p>

Android está en **[Google Play, open testing](https://sink.gamas.workers.dev/uxnan-android)**.
iOS todavía no se publica, pero el código ya existe: es un proyecto Flutter, así
que puedes compilarla y correrla tú mismo en tu propia Mac (ve
**[uxnanmobile/README.md → Getting started](uxnanmobile/README.md#getting-started)**).
Aviso: las notificaciones push podrían no funcionar en una compilación propia de
iOS, porque las credenciales de firma de APNs no vienen incluidas en el repo.

### El bridge (para Mobile, y para los chats de Desktop)

Uxnan Desktop ya lo trae y lo corre como tu servicio: no hay nada que instalar.
Para usar Mobile sin Desktop:

```bash
npm install -g uxnan-bridge
```

Ve **[bridge/README.md](bridge/README.md)** para el CLI completo, el autoarranque,
y los prerequisitos de inicio de sesión por agente.

---

## Seguridad

Cada byte entre tu teléfono y tu PC va sellado de extremo a extremo: un
intercambio de claves X25519, identidades firmadas con Ed25519, y cifrado
AES-256-GCM; tu relay opcional, que corre en tu propia cuenta de Cloudflare,
solo ve sobres sellados, nunca tu código. Las
acciones de GitHub pasan por tu propio CLI `gh`, que guarda su token OAuth en el
keychain de tu sistema. Uxnan solo lee un estado de sesión sanitizado y nada
más. ¿Encontraste una vulnerabilidad? Por favor no abras un issue público. Ve
**[SECURITY.md](SECURITY.md)**.

## Apoya el proyecto

Uxnan es gratis, de código abierto, y hecho en mi tiempo libre. Si te resulta
útil, una estrella me dice que la gente de verdad lo está usando, y un café
ayuda de verdad a que siga avanzando. 🙏

<p align="center">
  <a href="https://sink.gamas.workers.dev/buymeacoffee">
    <img src="https://raw.githubusercontent.com/luisgamas/buttons-design/main/buy_me_a_coffe/buy_me_a_coffe_fill.png" height="40" alt="Buy Me a Coffee" />
  </a>
  <a href="https://sink.gamas.workers.dev/paypal-donations">
    <img src="https://raw.githubusercontent.com/luisgamas/buttons-design/main/paypal/paypal_fill.png" height="40" alt="Donar vía PayPal" />
  </a>
  <a href="https://sink.gamas.workers.dev/github-sponsor">
    <img src="https://raw.githubusercontent.com/luisgamas/buttons-design/main/github_sponsor/github_sponsor_fill.png" height="40" alt="Patrocinar en GitHub" />
  </a>
</p>

## Contribuir

¿Quieres compilar, correr o contribuir a Uxnan? Empieza con
**[CONTRIBUTING.md](CONTRIBUTING.md)** para la preparación y los controles de
calidad, y **[AGENTS.md](AGENTS.md)**, la única fuente de verdad para
convenciones y reglas de arquitectura. Cada componente también tiene su propio
`README.md`, `docs/` y `CHANGELOG.md`:
[`uxnandesktop/`](uxnandesktop/README.md) ·
[`uxnanmobile/`](uxnanmobile/README.md) · [`bridge/`](bridge/README.md) ·
[`relay/`](relay/README.md) · [`shared/`](shared/README.md) · [`web/`](web/README.md).

## Licencia

Uxnan se publica bajo la [Mozilla Public License 2.0](LICENSE).
