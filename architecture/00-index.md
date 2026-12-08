# Uxnan — Documentación Técnica (Especificación Móvil)

> **Versión:** 1.4.0
> **Fecha:** 2026-12-06
> **Estado:** Definición inicial — borrador técnico completo, sincronizado con código ALPHA
> **Plataformas objetivo:** Android (principal), iOS (principal)
> **Stack:** Flutter / Dart, Clean Architecture, Riverpod 3.x (manual)
> **Monorepo:** Este directorio (`architecture/`) contiene la especificación PRD+SRS de la app móvil Flutter.

> **Resumen ejecutivo (1.4.0):** el push en segundo plano va sellado para
> cada teléfono y lo entrega la pasarela de push del publicador (`02a` §5.9.5,
> §5.10.2); la fila *Push FCM* de la tabla de estado lo refleja.

> **Resumen ejecutivo (1.3.0):** el relay pasa a ser el **propio de cada
> usuario** — un Cloudflare Worker que el bridge despliega en la cuenta del
> usuario (`02a` §5.10) — y el QR de pairing a la v3 (`relay: {url, routingId,
> ticket?}`). Nueva fila de estado *Relay propio*; el código del relay Node se
> eliminó.

> **Regla de mantenimiento (ver `AGENTS.md` → *Spec drift control (non-negotiable)*):**
> esta carpeta es la **fuente de verdad** para la arquitectura del sistema.
> Cualquier item marcado `DONE` / `DONE & validated end-to-end` en
> `uxnanmobile/FOR-DEV.md`, `bridge/FOR-DEV.md`, `relay/FOR-DEV.md` o
> `uxnandesktop/FOR-DEV.md` debe reflejarse aquí **en el mismo conjunto de
> cambios**, no solo en el `CHANGELOG.md`. Si un item contradice esta spec,
> abrir un `FOR-DRIFT` en el `FOR-DEV.md` correspondiente. La spec NO debe
> quedar atrás del código en un release.

---

## Documentos

| # | Documento | Descripción | Audiencia |
|---|---|---|---|
| 01 | [Visión del Producto](01-product-vision.md) | Qué es Uxnan, qué ofrece, cómo funciona, flujos críticos, MVP y roadmap | Product owners, stakeholders, nuevos miembros del equipo |
| 02a | [Arquitectura del Sistema y Módulos](02a-system-architecture.md) | Arquitectura detallada, interfaz de adaptadores, todos los módulos del sistema (dominio, servicios, infra, UI, pairing, timeline, Git, bridge, transporte, relay), modelos de dominio, estructura de directorios | Desarrolladores, arquitectos |
| 02b | [Contratos, Requisitos y Paquetes](02b-contracts-and-requirements.md) | Contratos JSON-RPC, paquetes Flutter recomendados, requisitos funcionales y no funcionales, seguridad y criptografía, gestión de estado y persistencia | Desarrolladores, QA |
| 02c | [Guía de Implementación](02c-implementation-guide.md) | Providers Riverpod 3.x, adaptadores de agente, diseño UI/M3, plan de pruebas, CI/CD, i18n, permisos, despliegue, manejo de errores, base de datos Drift, reconexión, SSH, onboarding, settings, apéndices técnicos | Desarrolladores, contribuidores |
| 03 | [Guía de Referencia Técnica](03-technical-reference.md) | Convenciones de código, nomenclatura, commits, reglas de imports entre capas, flujos de autenticación por agente, bootstrap del proyecto, flavors, consideraciones de plataforma, glosario | Desarrolladores, onboarding técnico |

---

## Estado de implementación

> Esta sección registra el avance de implementación frente a la especificación; se actualiza con cada incremento. La rama de trabajo de la app móvil es `uxnanmobile`. El detalle por incremento vive en `uxnanmobile/CHANGELOG.md`. Snapshot vivo de "dónde estamos vs. dónde queríamos estar" en `uxnanmobile/FOR-DEV.md` (sección *Recommended next steps* + *What still blocks a complete MVP*).

**uxnanmobile (Flutter) — rama `uxnanmobile`:**

| Área | Estado | Notas |
|---|---|---|
| Bootstrap (Android+iOS, package Dart `uxnan`, bundle `dev.luisgamas.uxnanmobile`) | ✅ Hecho | `flutter analyze` sin issues; `minSdk` 24, iOS 15 |
| Estructura de capas (`core/`, `domain/`, `application/`, `infrastructure/`, `presentation/`) | ✅ Hecho | Ver 02a §7 |
| Capa `core/` (constantes de protocolo, errores tipados, extensiones, logger/debouncer) | ✅ Hecho | — |
| Enums de dominio | ✅ Hecho | 02a §5.1.2 |
| Sistema visual M3 (tokens + tema adaptativo claro/oscuro) | ✅ Hecho | 02c §3.1 |
| **Lenguaje de diseño "Neural Expressive" (M3 Expressive)** | ✅ Hecho | `uxnanmobile/docs/neural-expressive-design.md`; Icon Surfaces, top bar transparente + scroll veil, pill input flotante, card lists con esquinas dinámicas, spring-motion tokens |
| Arranque (`main`/`app`/router), i18n (en/es) | ✅ Hecho | — |
| Persistencia drift (esquema completo de 10 tablas + `UxnanDatabase`) | ✅ Hecho | 02c §10 |
| Repositorios drift: `Thread`, `ComposerDraft`, `Message`, `Turn`, `Project`, `TrustedDevice`, `git_action_log` (+ providers DI) | ✅ Hecho | — |
| Gestión de estado | Riverpod **3.x** manual | Decisión 2026-06-05 (ver abajo); API `Notifier`/`NotifierProvider` |
| Primitivas crypto E2EE (key gen, handshake Ed25519/X25519/HKDF, envelope AES-256-GCM, fingerprint) | ✅ Hecho | 02a §5.9; verificado con vectores RFC/NIST |
| Mecánica de transporte (WebSocket, handshake `performHandshake`, `SecureChannel` seq/replay, correlador, backoff, outbound buffer) | ✅ Hecho | 02a §5.9; handshake de 2 partes probado en memoria |
| Orquestación `SessionCoordinator` (ConnectionPhase + reconexión + providers Riverpod) + `SecureStore`/`PhoneIdentityStore` + `TransportSelector` (**direct LAN/Tailscale** primero, después el relay propio del PC) | ✅ Hecho | 02a §5.2.1; probado con bridge simulado (connect, RPC, reconexión) y validado on-device en LAN/Tailscale (post-Windows-Firewall) |
| `IncomingMessageProcessor` + integración WS en vivo contra bridge real | ✅ Hecho | Probado físicamente (móvil ↔ bridge directo en LAN/Tailscale; el relay Node anterior también, ya eliminado) |
| **Relay propio del usuario** (Cloudflare Worker + Durable Object desplegado por el bridge; `relay/*`, `stream/relay/updated`, `BridgeSettings.relay`, QR v3 con ticket, `RelayClient` en el móvil) | 🟡 Hecho, sin validar en dispositivo | 02a §5.10; relay probado sobre el runtime real de Workers y contra un relay desplegado en Cloudflare; bridge y móvil probados contra el runtime local. Falta: una corrida en dispositivo y las pantallas (móvil y desktop) — `relay/FOR-DEV.md`, `uxnanmobile/FOR-DEV.md`, `uxnandesktop/FOR-DEV.md` |
| **Descubrimiento LAN + direcciones directas LAN/Tailscale** | ✅ Hecho | El bridge anuncia `hosts: string[]` en el `PairingPayload`; el móvil los prueba primero y cae al relay. Para el código manual, `_uxnan._tcp.local` permite elegir un bridge en la LAN: el bridge se une/anuncia explícitamente por cada IPv4 elegible para soportar PCs multi-homed. mDNS solo sugiere el host, nunca publica el código ni crea confianza. |
| Reconexión robusta: heartbeat `bridge/status`, single-flight, ping WS, "Verificar conexión", sessionId estable | ✅ Hecho | 02c §11 |
| **Registro de conexión + diagnóstico + comprobaciones** (log redactado por PC en su propia pantalla con filtros y *Copy/Share*, causa probable por reglas, ocho comprobaciones fijas en *Connection details* que se actualizan en su sitio sin tocar la sesión en uso) | 🟡 Hecho, sin validar en dispositivo | 02c §11.5; probado contra fakes que lanzan lo que lanza el transporte. Falta: provocar cada causa y cada comprobación en un teléfono real — `uxnanmobile/FOR-DEV.md` |
| Pairing — **lógica** (`PairingPayload` v3, `PairingValidator`, `TrustedDevice` repo, `processPairingPayload`) | ✅ Hecho | 02a §5.5; **QR + código manual** (manual es bridge-first, no relay — ver §5.5.3) |
| Pairing — **UI** (onboarding 4 páginas, `QrScannerScreen`, `UpdatePromptDialog`, `ManualCodeScreen`, `MyDevicesScreen`, rutas) | ✅ Hecho | M3; estado sin PCs integrado en el cuerpo de Dispositivos con AppBar persistente y logo Uxnan; verificado on-device en Android |
| Conversación/timeline — **dominio + datos** (`MessageContent` polimórfico, `Message`/`Turn`, `DriftMessageRepository`, `MessageDeduplicator`, `TurnTimelineSnapshot` + reducer) | ✅ Hecho | 02a §5.6/§6.2 |
| Conversación — **managers** (`ThreadManager`, `IncomingMessageProcessor`, eventos de dominio + streaming, **per-thread in-memory buffer** que sobrevive a la navegación) | ✅ Hecho | 02a §5.2.2/§5.2.5 |
| **Native-session conversation convergence** (completed turns written from Codex/OpenCode/Claude/pi/Zero/Grok clients) | ✅ Done | Bridge reconciles on idle `turn/list` and watches the transcripts of the threads clients read, announcing merges with `stream/history/changed`; Mobile re-reads the open conversation on that notification (no polling) and persists external user + assistant messages without duplicating its own turns. Antigravity is explicitly unsupported because `agy` exposes no readable transcript. **Both directions**: the bridge also releases the agent session between turns, so a conversation started on the phone opens in the agent's own client (Codex grants one writer per thread — 02a §5.8.8). |
| Conversación — **UI** (`ConversationScreen` con M3 + Neural Expressive, renderers, composer anclado abajo) cableada a datos reales | ✅ Hecho | Auto-follow cede al scroll manual; proceso secundario en disclosures tonales contraídos; prompts largos expandibles; composer reactivo al foco + franja plegable de contexto del turno; modelo/agente del thread, git por `cwd` real |
| **Indicador "Responding…" por thread** | ✅ Hecho | `ThreadActivity` + `threadActivityProvider`; antes del primer token la etiqueta usa skeleton, después desaparece y el loader avanza inline tras el último token como cursor de escritura |
| **Réplica del bridge: una sola capa** (`sync/changes` por revisión, registro de proyectos espejo, carpeta de inicio compartida, presencia del desktop, origen de cada conversación) | ✅ Hecho (pendiente verificación en dispositivo contra un desktop) | `BridgeReplica` es la única escritura de hilos y proyectos del bridge; cursor por PC en drift; notificaciones con `rev` (una tardía se descarta, un salto re-sincroniza). 02a §5.8.17 |
| Flujo **Nueva conversación** (proyecto del registro del PC — o **agregar uno** con `project/add` desde el **folder browser** `workspace/browseDirs` — + agente `agent/list` + modelo `agent/models`) + **selector de modelos** (`thread/setModel`, `AgentModel[]` estructurado) | ✅ Hecho | Diálogo M3 full-screen Neural Expressive; comparación directa de agentes en tarjetas de esquinas dinámicas (chips sólo en la selección); skip onboarding si ya hay PC |
| **Adjuntar imágenes y archivos** (image picker **multi-selección**, archivos, base64 inline, **chips dentro del texto**) | ✅ Hecho (imágenes gated by `AgentCapabilities.images`) | Envío en `turn/send { text, attachments }` con un `ATTACHMENT_MARKER` (U+FFFC) por adjunto en su sitio (`02a` §5.8.12). Cada adjunto es un **chip en la frase**, donde estaba el cursor (miniatura o icono de tipo + nombre; tap en una imagen abre la vista previa); ya enviado, la burbuja lo dibuja en el mismo sitio. Tope de 10 imágenes y 10 archivos por mensaje |
| **Voz → texto** en el composer (`speech_to_text`) | ✅ Hecho | Verificado on-device (Android); iOS pending `NSMicrophoneUsageDescription`/`NSSpeechRecognitionUsageDescription` (FOR-HUMAN) |
| **Stop the turn** mid-run | ✅ Hecho | `turn/cancel` desde el composer |
| **Per-model run-option knobs** (data-driven, `AgentModel.options`) | ✅ Hecho | Renderizado genérico (`enum`/`toggle`); el bridge anuncia por modelo |
| **Context-usage indicator** (porcentaje si el modelo tiene ventana; token count si no; **0 baseline** para agentes con `reportsContextUsage`) | ✅ Hecho | `usage { tokens, contextWindow? }` en `turn/completed` |
| **Context-compaction milestones** (durables, causa/tokens cuando existen) | ✅ Hecho | `CompactionContent` por `stream/content/block`; señales reales de Codex/Claude/OpenCode/pi, sin inferencia para Zero/Grok/Antigravity |
| **Per-agent `auth/status`** (banner en conversación, red dot en lista, "Check sign-in" en nueva-conversación, auto-refresh en resume) | ✅ Hecho | Sanitizado (nunca tokens) |
| **Interactive approval** (Approve / Reject / "allow session", persistido) | ✅ Hecho (app + bridge) | El bridge emite un `approval` content block; el móvil responde con `turn/send { approvalResponse }`. La decisión se persiste en SharedPreferences y la card queda en estado "Decision recorded" tras scroll/restart. Echo demo, Claude Code (stream-json `can_use_tool`), Codex (`app-server`), OpenCode (`permission.asked`) y Zero/Grok (ACP) están cableados; pi y Antigravity no exponen un canal pre-tool headless. |
| **Threads por PC + connection-targeted live actions** | ✅ Hecho | `Thread.deviceId`; todas las acciones live apuntan al PC con canal real; browsing es read-only |
| **Acciones por thread** (rename, archive/unarchive, delete, copy id) | ✅ Hecho | `thread/rename|archive|unarchive|delete`; archival en pantalla separada |
| **Título automático de conversación** | ✅ Hecho | Conserva el título del bridge; si sigue siendo placeholder, el primer prompt crea un título breve vía `thread/rename`, sin sobrescribir renombres manuales |
| **Remove device** (unpair) | ✅ Hecho | Envía `bridge/removeTrustedDevice` con el id del teléfono, luego borra local |
| **Git** (status, commit, push, pull, branches, switchBranch, createBranch, createWorktree, discard, undoCommit, createPr, revert, deleteBranch, removeWorktree, per-file `git/diff`) | ✅ Hecho | UI: full-screen `GitScreen` (ruta de la carpeta, abierta desde la conversacion o desde la fila de carpeta) con staging por hunk, switch con auto-stash, smart PR, undo-commit, diff per-file unificado |
| **Push FCM** (registro de token, notificaciones locales, deep-link, preferencias Replies/Errors, foreground suppression, persistencia entre reinicios, multi-device) | ✅ Hecho (gated) | **Push sellado por el bridge para cada teléfono** (X25519 + HKDF + AES-256-GCM, 02a §5.9.5) y entregado por la **pasarela de push** del publicador (`relay/src/push-gateway/`, 02a §5.10.2), única ruta: el relay no tiene push; gated en desplegar la pasarela (FOR-HUMAN); Android listo, iOS muestra texto genérico hasta la extensión de notificaciones (FOR-DEV) y pending APNs key en Firebase (FOR-HUMAN) |
| **Settings** (theme, language, notification preferences, personalization) | ✅ Hecho | Persistido vía `AppearancePreferencesStore` / `NotificationPreferencesStore` |
| **Custom themes** (temas personalizables) | ✅ Hecho | El usuario diseña temas Material 3 en una **librería multi-tema** con una pantalla **Theme Manager dedicada** (`ThemeManagerScreen`), separada de Personalización. Un `CustomTheme` puede ser **single-brightness** (light-only o dark-only) o **dual**; el lado faltante se deriva de los key colors del lado autorado vía Material 3 (`fromDualSchemes` / `single` / `derivedFromSeed`). El Theme Manager muestra un **grid de cards de preview en vivo** (dual = light\|dark lado a lado, single = un panel) con chip de brillo + badges *Active*/*Built-in*; tap activa, **long-press** entra en multi-select para borrar/exportar en bloque; *New* / *Import* / *Export all* / *Reset* viven en el `NeTopBar`. Import/Export usan **bottom sheets** (`theme_sheets.dart`) y aceptan formatos nativo, Material Theme Builder y flat (object o array). Personalización quedó adelgazada: picker de theme-mode (un *dual* deja libre System/Light/Dark; un *single* fuerza su brillo vía `effectiveThemeModeProvider`/`themePickerEnabledProvider`), una card compacta de custom-theme (master switch + entrada al manager con preview del activo) y el idioma. El editor ([`CustomThemeEditorScreen`](../../uxnanmobile/lib/presentation/screens/settings/custom_theme_editor_screen.dart)) muestra tabs Light/Dark solo para un dual (un single muestra su lado + *Add a {light/dark} side*), con HSV picker por rol y *Derive from seed*. Persistido en `shared_preferences` (`uxnan.appearance.customThemes` JSON array, `…activeCustomThemeId`, `…useCustomTheme`); `schemaVersion` 1→2 (docs v1 cargan como dual). Ver `02c-implementation-guide.md` §3.1. |
| **Persistencia de sort/density** | ✅ Hecho | `ThreadListPreferencesStore` persiste sort + density de la lista de threads |
| **Project-level thread scoping** | ✅ Hecho | La barra de filtros de threads abre con un **scope selector** (Agent / Project) a la izquierda; los chips a la derecha cambian según el scope activo (*All + cada agente* o *All + cada proyecto* por `projectId`/`cwd`). Solo un scope visible a la vez; cambiar de scope limpia el filtro de la otra dimensión. Sobre los hilos que mantiene la réplica (02a §5.8.17). (`threads_screen.dart` `_ScopeSelector`/`_ThreadScope`) |
| **Verificador de actualizaciones in-app** (sin instalación silenciosa) | ✅ Hecho (pendiente re-verificación on-device del flujo completo) | Chequeo en launch/resume con **intervalo configurable** (cada inicio / 6 / 12 / 24 por defecto / 48 h / semanal / mensual), **versión actual**, *Buscar ahora*, y un flujo **descargar → instalar dentro de Ajustes → Actualizaciones** (más el banner descartable en Conversaciones, en sync). Android = Play In-App Update **flexible** (descarga en background con % real + instalación in-app); iOS = lookup de versión en App Store (`dio`, iTunes) + overlay StoreKit `SKStoreProductViewController`. Un solo paquete `in_app_update_flutter` tras un `AppUpdateService` guardado. **Un update flexible es reanudable:** la descarga la posee Play y sobrevive al proceso que la inicia, así que el stream en vivo no puede ser la única fuente de verdad — cada chequeo relee la etapa que Play reporta (`AppUpdateStatus.installStage`, desde `AppUpdateInfo.installStatus`) y retoma el flujo donde está: un update ya iniciado sigue contando como disponible (Play pasa a reportar `developerTriggeredUpdateInProgress`, no `updateAvailable`), uno descargado vuelve como *Instalar ahora*, y un update pendiente **salta el intervalo** en cada foreground (el intervalo rige buscar una versión *nueva*, no terminar la que el usuario ya aceptó). Android requiere un build del **track interno de Play** para reportar updates; iOS queda inerte hasta tener listing en App Store (`uxnanmobile/FOR-HUMAN.md`). El canal **APK/GitHub Releases** queda como follow-up (no lo cubre el plugin). |
| **Migración iOS (build, APNs, Info.plist, signing)** | ⏳ Bloqueado por FOR-HUMAN | El primer build de iOS solo es posible en macOS; sin APNs key la entrega iOS queda diferida |

> Detalle completo del avance en `uxnanmobile/CHANGELOG.md`; lo pendiente, en `uxnanmobile/FOR-DEV.md`.

> **Decisión de gestión de estado (2026-06-05):** el proyecto usa **Riverpod 3.x** manual (no 2.x). Los ejemplos de la especificación que usan `StateNotifierProvider` (API 2.x) se adaptan a la API moderna `Notifier`/`NotifierProvider`/`AsyncNotifierProvider`. Sigue sin usarse `riverpod_generator`.

---

## Estructura del Monorepo

El proyecto Uxnan está organizado como un monorepo que agrupa todos los componentes del ecosistema:

```
uxnan/                           # Monorepo raíz
├── architecture/                # Documentación de arquitectura del ecosistema (especificación móvil; fuente de verdad)
├── uxnanmobile/                 # Proyecto Flutter (Android + iOS)
├── bridge/                      # Node.js daemon para PC (standalone o embebido en desktop)
├── uxnandesktop/                # App de escritorio ADE (Tauri 2 + Rust + Svelte 5)
├── relay/                       # Relay propio del usuario: Cloudflare Worker que despliega el bridge (opcional)
├── shared/                      # Contratos compartidos (tipos, JSON-RPC schemas)
└── README.md
```

| Carpeta | Descripción |
|---|---|
| `architecture/` | Contiene la especificación completa (PRD + SRS) de la app móvil Flutter: visión del producto, arquitectura del sistema, contratos, guía de implementación y referencia técnica. Es la **fuente de verdad** para la arquitectura del sistema móvil y de los contratos cross-component (E2EE, JSON-RPC, bridge, relay). Sujeto a la regla de control de desfase en `AGENTS.md`. |
| `uxnanmobile/` | Proyecto Flutter que implementa la app móvil de Uxnan para Android e iOS. Su especificación técnica vive en `architecture/`. |
| `bridge/` | Daemon Node.js para PC que actúa como puente entre la app móvil y los recursos de la computadora (Git, sistema de archivos, terminal). Es un componente standalone que también puede integrarse dentro de la app de escritorio (`uxnandesktop/`). |
| `uxnandesktop/` | App de escritorio ADE (Agente de Desarrollo Embarcado) construida con Tauri 2, Rust y Svelte 5. Contiene su propia documentación técnica en `uxnandesktop/architecture/`. |
| `relay/` | El relay propio de cada usuario: un Cloudflare Worker + Durable Object que el bridge despliega en la cuenta de Cloudflare del usuario, para que el móvil llegue al bridge desde otra red. **Opcional** (2026-10): la ruta primaria del producto es LAN-direct / Tailscale-direct; Uxnan no hospeda ningún relay. |
| `shared/` | Contratos compartidos entre todos los componentes: definiciones de tipos TypeScript, schemas JSON-RPC y cualquier otra interfaz común que necesiten consumir múltiples proyectos del monorepo. |

---

## Convenciones de esta documentación

- **Idioma:** Español como idioma principal. Código y nombres técnicos en inglés.
- **Código fuente:** Los bloques de código son especificaciones de referencia, no código listo para copiar-pegar. Representan la estructura y el contrato esperado.
- **Riverpod:** Todos los providers se declaran manualmente (sin `riverpod_generator`). Ver convenciones en el documento 03.
- **Arquitectura:** Clean Architecture con capas `domain/`, `infrastructure/`, `presentation/`, y `core/` para utilidades transversales.
- **Material Design 3:** El sistema visual usa tokens M3 centralizados con `ColorScheme` semántico.

---

## Origen

Estos documentos fueron derivados del whitepaper original `whitepaper.md` (v1.0.0, 2026-06-03) y reorganizados en documentos enfocados por tema. No se ha perdido información del documento original; se ha adaptado ligeramente la gestión de estado (Riverpod manual 3.x) y el sistema visual (Material Design 3 semántico).

Posteriormente, el proyecto se reestructuró como monorepo para agrupar todos los componentes del ecosistema Uxnan (app móvil, bridge, app de escritorio, relay y contratos compartidos) en un único repositorio. Los whitepapers originales (`architect-mobile.md` y `architect-desktop.md`) se trasladaron a `architecture.old/` como referencia histórica, y esta carpeta (`architecture/`) se consolidó como la especificación técnica oficial de la app móvil.

---

> **Nota:** Este índice y los documentos de `architecture/` son la fuente de verdad para la especificación de la app móvil Uxnan y para los contratos cross-component (E2EE §5.9, bridge §5.8, relay §5.10). Para la app de escritorio, consultar la documentación técnica en `uxnandesktop/architecture/`. El monorepo aplica la regla de control de desfase en `AGENTS.md` → *Spec drift control (non-negotiable)* para mantener esta spec sincronizada con el código.
