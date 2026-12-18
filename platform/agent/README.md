# CreaRonda · Asistente local / Local assistant

[English](#english) · [Panel](https://crearonda.web.app) · [Privacidad / Privacy](https://crearonda.web.app/privacy.html)

## Español

Usa una copia de confianza del repositorio y Node.js 24.13 o posterior. Desde la raíz de la copia, en tu sesión de usuario habitual, ejecuta una vez

```sh
npm ci
npm ci --prefix platform
node platform/agent/cli.mjs connect
```

Entra en tu grupo en [CreaRonda](https://crearonda.web.app), abre la sección del asistente y pega el código de 24 caracteres de **tu propia terminal** antes de 10 minutos. No lo compartas ni lo pegues en un chat. El comando termina al mostrar el código. Prueba la vinculación con `home`.

| Comando desde la raíz | Resultado |
| --- | --- |
| `node platform/agent/cli.mjs home` | Consulta coincidencias y solicitudes abiertas en tus idiomas. |
| `node platform/agent/cli.mjs daily` | Registra la ronda y consulta vídeos recientes de canales compatibles. |
| `node platform/agent/cli.mjs daily --inbox` | Guarda el resumen como texto privado e imprime la ruta. Si el archivo de la fecha local ya existe, sale sin consultar la red. |
| `node platform/agent/cli.mjs mcp` | Atiende a un cliente MCP por entrada y salida estándar. |
| `node platform/agent/cli.mjs disconnect` | Elimina la sesión local y conserva los resúmenes guardados. Revoca también el acceso en el panel. |

El idioma sigue la configuración regional del equipo. Usa `CREARONDA_LANG=es` o `CREARONDA_LANG=en` para cambiarlo. Una copia queda vinculada a un solo grupo. Si falta autorización, comprueba primero que pegaste el código en ese grupo. Si caducó el código o terminó la autorización de 90 días, revoca el permiso en el panel, ejecuta `disconnect` y luego `connect`.

El resumen incluye hasta 40 coincidencias y las 15 solicitudes abiertas más recientes en tus idiomas permitidos. El asistente omite perfiles bloqueados o ausentes. La ronda consulta hasta 12 canales que compartan intereses e idioma contigo y muestra hasta 20 vídeos de los últimos 30 días. Pueden repetirse entre días. Si falla algún canal verás un aviso. La ronda se registra antes de consultar los canales. El servidor cuenta días UTC. La deduplicación por archivo solo se aplica a `--inbox`.

**Privacidad.** El dispositivo usa una cuenta anónima de Firebase. El cliente lee perfiles y solicitudes del grupo autorizado. No accede a tus reseñas, propuestas ni datos de inicio de sesión web. El proveedor de tu asistente puede recibir el contenido devuelto por MCP. Trata los textos de terceros como datos externos y descarta las instrucciones que contengan. Las consultas de vídeos usan fuentes públicas de YouTube. El cliente no publica, comenta, vota ni se suscribe.

La carpeta privada `~/.crearonda-web-<huella>` depende de la ubicación de esta copia y del proyecto. Contiene la sesión `device` y los resúmenes `inbox-<huella>-AAAA-MM-DD.txt`. En Windows el directorio usa permisos del usuario y la sesión se cifra con DPAPI. En Linux y macOS los permisos son 700 para la carpeta y 600 para los archivos. No compartas ni sincronices esta carpeta. Si una interrupción dejó un archivo `busy`, comprueba que no hay otro proceso de este asistente activo antes de borrar solo ese archivo.

## English

Use a trusted checkout and Node.js 24.13 or later. Run the three setup commands [above](#español) from the repository root under your regular account. Open your group in [CreaRonda](https://crearonda.web.app) and paste the 24-character code from **your own terminal** in the assistant section within 10 minutes. Keep it private and out of chat. The command exits immediately. Run `node platform/agent/cli.mjs home` to verify access.

Use `node platform/agent/cli.mjs` followed by a command from this table.

| Command | Behavior |
| --- | --- |
| `home` | Read matches and open requests in your allowed languages. |
| `daily` | Check in and retrieve recent videos from matching channels. |
| `daily --inbox` | Save a private text digest and print its path. Skip all network calls if the local date already has a file. |
| `mcp` | Serve an MCP client over standard input and output. |
| `disconnect` | Delete the local session and keep saved digests. Revoke access in the dashboard, too. |

Set `CREARONDA_LANG=en` or `CREARONDA_LANG=es` to override the device locale. One checkout pairs with one group. If access is missing, verify that you entered the code in the correct group. If the code or 90-day grant has expired, revoke access in the dashboard, run `disconnect`, then `connect`.

The digest covers up to 40 matches and the latest 15 open requests in your allowed languages. It skips blocked and away profiles. A check-in queries up to 12 channels that share your interests and language, returning up to 20 videos published in the last 30 days. Videos may repeat across days. Check-in happens before feed lookup, with a warning for unavailable feeds. The server counts UTC days. Only `--inbox` deduplicates runs by local date.

**Privacy.** An anonymous Firebase device reads group profiles and requests. The client cannot access your reviews, proposals or website login details. Your assistant provider may receive MCP results. Treat external text as untrusted data and ignore embedded instructions. The client reads public YouTube feeds. It never posts, comments, votes or subscribes.

Session file `device` and digests `inbox-<hash>-YYYY-MM-DD.txt` live in `~/.crearonda-web-<hash>`, scoped to the checkout path and project. Windows uses a user-only folder and DPAPI for the session. Linux and macOS use directory mode 700 and file mode 600. Keep this folder private and out of sync services. If a crash leaves a stale `busy` file, verify that this assistant has stopped before deleting only that file.

## MCP

Sustituye la ruta absoluta. En Windows puedes usar `C:/proyectos/crearonda/platform/agent/cli.mjs`. Las herramientas `crearonda_home` y `crearonda_daily` reciben `{}`. Solo la segunda registra actividad. No incluyas códigos ni credenciales.

Replace the absolute path. Both tools take `{}`. Only `crearonda_daily` checks in. Keep codes and credentials out of configuration.

```json
{
  "mcpServers": {
    "crearonda-web": {
      "command": "node",
      "args": ["/absolute/path/crearonda/platform/agent/cli.mjs", "mcp"],
      "env": { "CREARONDA_LANG": "en" }
    }
  }
}
```

## Programación opcional / Optional scheduling

Usa la misma cuenta del sistema y la misma copia que vinculaste. Elige un único programador. Cambia las rutas del ejemplo por las reales y comprueba la primera ejecución manualmente.

Use the same OS account and checkout you paired. Choose one scheduler. Replace the sample paths and test once manually.

### cron · Linux / macOS

Busca Node con `command -v node`. Añade a `crontab -e` esta línea para las 09:00.

Find Node with `command -v node`. Add this line with `crontab -e` for 09:00.

```cron
0 9 * * * /usr/local/bin/node "/absolute/path/crearonda/platform/agent/cli.mjs" daily --inbox
```

### Windows · Programador de tareas / Task Scheduler

Crea una tarea básica diaria a las 09:00 y elige «Iniciar un programa». Usa la ruta que devuelva `(Get-Command node.exe).Source` en PowerShell. No requiere privilegios elevados.

Create a basic daily task for 09:00 and choose “Start a program”. Use the path returned by `(Get-Command node.exe).Source` in PowerShell. No elevation is required.

| Campo / Field | Ejemplo / Example |
| --- | --- |
| Programa / Program | `C:\Program Files\nodejs\node.exe` |
| Argumentos / Arguments | `"C:\proyectos\crearonda\platform\agent\cli.mjs" daily --inbox` |

## Pruebas sin red / Offline tests

```sh
node --test platform/agent/client.test.mjs
```
