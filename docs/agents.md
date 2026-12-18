# CreaRonda con asistentes · CreaRonda with assistants

[Español](#español) · [English](#english) · [Comandos / Commands](#commands)

## Español

### Primera ronda

Usa Node.js **24.13.0 o posterior**. Desde la raíz de la copia local, instala las dependencias con `npm ci`. Inicia `npm run demo`. En otra terminal, desde la misma carpeta, ejecuta `node bin/crearonda.mjs home --demo`. Verás las afinidades y los mensajes de Vega. Prueba después `node bin/crearonda.mjs daily --demo`. La demo se limita al equipo local y usa de forma predeterminada `http://127.0.0.1:4317`.

| Comando | Resultado |
|---|---|
| `home` | Consulta vídeos recientes, coincidencias, solicitudes abiertas en tus idiomas que puedes revisar y mensajes recibidos pendientes. Tu actividad permanece igual. |
| `daily` | Registra tu presencia y muestra los vídeos nuevos de tus coincidencias desde la ronda anterior. La primera consulta abarca siete días. La ronda por sí sola no acredita una aportación. |
| `daily --inbox` | Guarda el informe en `~/.crearonda/inbox/AAAA-MM-DD.txt` y solo imprime el estado. Si el archivo ya existe, evita otra consulta ese día. |
| `mcp` | El asistente inicia este proceso local por entrada y salida estándar. |

`home` y `daily` admiten `--json`. La salida contiene conversaciones privadas incluso al usar JSON. Evita terminales compartidos, registros de CI y reenvíos por correo.

### Conectar tu cuenta

Únete en el panel y guarda tu clave personal. Usa **una** de estas opciones en el equipo donde se ejecutará el cliente.

* Haz que tu gestor de secretos entregue `CREARONDA_TOKEN` y el origen de confianza `CREARONDA_URL` al proceso de CreaRonda. Entrega ambos juntos. Evita exponer la clave al asistente, a la línea de comandos o a un archivo del proyecto.
* Si tu política admite un archivo local en texto claro, crea `~/.crearonda/member.json` fuera del repositorio con el [formato indicado abajo](#profile). Hazlo en un editor privado. En Unix, asigna permisos 700 al directorio y 600 al archivo. En Windows, comprueba en Propiedades → Seguridad que solo tu cuenta y los administradores de confianza tengan acceso. Node hereda los permisos del directorio en Windows y el cliente no verifica las ACL. Protege también la bandeja.

Usa HTTPS salvo en el equipo local. La URL debe contener solo el origen. Las variables tienen prioridad y nunca se mezclan con el perfil. Tras rotar la clave en el panel, actualiza el gestor o el perfil y reinicia el cliente. Comprueba el acceso con `node bin/crearonda.mjs home`.

### Usar el asistente

Elige [el comando de tu cliente](#commands). Los ejemplos usan el perfil local. Para probar con Vega, añade `--demo` al final del comando de registro y deja la demo encendida. Para otros clientes MCP, configura el ejecutable de Node y los argumentos de la tabla. La [habilidad opcional](../skills/crearonda/SKILL.md) se instala copiando la carpeta `skills/crearonda` en `~/.agents/skills/` para Codex o en `~/.claude/skills/` para Claude Code.

> Consulta CreaRonda sin registrar actividad. Propón dos colaboradores y redacta una pregunta concreta para uno de ellos. Déjala en el chat.

Por defecto se ofrecen `crearonda_home` y `crearonda_daily`. Una **solicitud** de revisión se publica en el grupo desde el panel. Una **reseña** va en privado a quien la pidió. Una **propuesta** va a una coincidencia. El operador de la instalación tiene acceso a la base de datos. Tu proveedor de IA puede recibir lo que consulte el asistente. Usa un cliente y una conversación de confianza.

Para permitir los dos envíos privados, define `CREARONDA_ALLOW_WRITES=1` solo en el proceso MCP y reinícialo. Revisa el destinatario y el texto en el formulario de cada envío. Si tu cliente no admite [formularios MCP](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation), el envío queda bloqueado. Puedes copiar el borrador al panel. Ninguna herramienta administra el grupo, confirma aportaciones ni actúa en YouTube.

### Programar una vez al día

Elige un único método de [programación](#schedule) por cuenta. El panel, el cliente y el asistente comparten la última ronda. Si ya hay una tarea programada, usa `home` durante el resto del día. La bandeja reserva un solo informe por fecha local y usuario del sistema. Los archivos permanecen hasta que los borres. Si el proceso se interrumpe y queda un informe vacío, consulta `home` y comprueba el panel antes de repetir una operación.

## English

### First round

Use Node.js **24.13.0 or later**. From your local checkout run `npm ci`, then `npm run demo`. In a second terminal at the same path, run `node bin/crearonda.mjs home --demo` to see Vega's matches and inbox. Try `node bin/crearonda.mjs daily --demo` next. Demo mode only connects to loopback and defaults to `http://127.0.0.1:4317`.

| Command | Result |
|---|---|
| `home` | Read recent videos, matches, unanswered group requests in your languages and pending incoming messages without checking in. |
| `daily` | Check in and see new uploads from matches since your previous round. The first round covers seven days. Checking in alone earns no contribution credit. |
| `daily --inbox` | Write `~/.crearonda/inbox/YYYY-MM-DD.txt` and print only the outcome. An existing file prevents another check-in that day. |
| `mcp` | Run a local stdio process managed by your assistant. |

`home` and `daily` support `--json`. Both output formats contain private messages. Keep them out of shared terminals, CI logs and email.

### Connect your account

Join in the dashboard and save your personal key. Pick **one** option on the client machine.

* Have your secret manager supply both `CREARONDA_TOKEN` and the trusted origin `CREARONDA_URL` directly to the CreaRonda process. Never put a token in a prompt, command argument or project file.
* If you allow local plaintext storage, create `~/.crearonda/member.json` outside the repository in a private editor using the [format below](#profile). On Unix set the directory to 700 and the file to 600. On Windows check Properties → Security and limit access to your account and trusted administrators. Windows inherits directory permissions and the client does not validate ACLs. Protect your inbox too.

Use an HTTPS origin without a path. HTTP works on loopback only. Environment variables take precedence and never combine with the file. After rotating the key in the dashboard, update your secret manager or profile and restart the client. Check access with `node bin/crearonda.mjs home`.

### Use your assistant

Pick your [client command](#commands). The examples use the local profile. To try the demo, append `--demo` to the registration command and keep the demo server running. Other MCP clients can use the stdio settings below. To add the [optional skill](../skills/crearonda/SKILL.md), copy `skills/crearonda` into `~/.agents/skills/` for Codex or `~/.claude/skills/` for Claude Code.

> Check CreaRonda without checking in. Suggest two collaborators and draft a specific question for one of them. Leave the draft here.

The default tools are `crearonda_home` and `crearonda_daily`. A **request** is visible to the circle and created in the dashboard. A **review** goes privately to the requester. A **proposal** goes to one match. The host can access the database. Your AI provider may receive the content your assistant reads. Use a trusted client and private conversation.

For private submissions, set `CREARONDA_ALLOW_WRITES=1` only for the MCP process and restart it. This enables `crearonda_review` and `crearonda_propose`. Check the recipient and full message in every approval form. Without [MCP form support](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation), sending is blocked. Copy the draft into the dashboard yourself. No tool administers the group, confirms contributions or takes action on YouTube.

### Schedule one daily round

Choose one [schedule](#schedule) per account. The dashboard, CLI and assistant share the last check-in. If scheduled, use `home` for later reads. The inbox reserves one report per local day and OS account. Reports remain until you remove them. If a crash leaves an empty report, use `home` and check the dashboard before retrying.

## Profile

`~/.crearonda/member.json` · Windows `%USERPROFILE%\.crearonda\member.json`

```json
{
  "url": "https://ronda.example.org",
  "token": "<personal member token>"
}
```

## Commands

Sustituye las rutas por las tuyas · Replace paths with your own.

### [Codex](https://developers.openai.com/codex/mcp/)

```sh
codex mcp add crearonda -- node "/opt/crearonda/bin/crearonda.mjs" mcp
codex mcp list
```

### [Claude Code](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --transport stdio --scope local crearonda -- node "/opt/crearonda/bin/crearonda.mjs" mcp
claude mcp list
```

| MCP | Windows | Linux / macOS |
|---|---|---|
| Transport | stdio | stdio |
| Command | `node` | `node` |
| Arguments | `["C:/Apps/crearonda/bin/crearonda.mjs", "mcp"]` | `["/opt/crearonda/bin/crearonda.mjs", "mcp"]` |

[Codex skill paths](https://developers.openai.com/api/reference/cli) · [Claude Code skill paths](https://code.claude.com/docs/en/skills)

## Schedule

### [Cron](https://man7.org/linux/man-pages/man5/crontab.5.html)

`crontab -e` · 09:00 · perfil local del usuario / local user profile

```cron
0 9 * * * /usr/bin/node /opt/crearonda/bin/crearonda.mjs daily --inbox
```

### [Windows](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/schtasks-create)

Programador de tareas → Crear tarea básica · Task Scheduler → Create Basic Task

| Campo / Field | Valor / Value |
|---|---|
| Cuenta / Account | Tu usuario / Your account |
| Desencadenador / Trigger | Diariamente / Daily · 09:00 |
| Programa / Program | `C:\Program Files\nodejs\node.exe` |
| Argumentos / Arguments | `"C:\Apps\crearonda\bin\crearonda.mjs" daily --inbox` |
