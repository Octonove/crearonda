# Alojamiento · Hosting

[Español](#español) · [English](#english) · [Configuration](#configuration) · [Google](#google) · [Docker](#docker)

## Español

**¿Ya tienes una invitación?** Abre la dirección de la comunidad, pulsa «Unirme» y usa el código. Guarda tu token de miembro en un gestor de contraseñas. No necesitas alojar nada para participar. Para conectar un asistente sigue [esta guía](agents.md).

### Tu propio servidor

1. Desde una copia del repositorio usa Node.js 24.13+ y ejecuta `npm ci`. Para explorar con datos de ejemplo, `npm run demo`. Detén la demo antes de usar el mismo puerto.
2. Genera en tu gestor de contraseñas una clave aleatoria de al menos 32 caracteres. Inyéctala en la variable de entorno `CREARONDA_ADMIN_KEY` del servidor. La necesitarás al crear una comunidad. Nunca la compartas con los miembros.
3. Ejecuta `npm start`. En el mismo equipo abre [127.0.0.1:4317](http://127.0.0.1:4317). Usa la dirección exacta. El servidor comprueba el host.
4. Elige «Crear comunidad». Introduce la clave del servidor, el nombre, los idiomas admitidos y tu perfil. Guarda el token personal que aparece después del alta. La clave del servidor y el código de invitación no permiten recuperar un token perdido. La sesión web se guarda en la pestaña.
5. En «Comunidad», copia la invitación. Comparte en privado **la dirección del servidor y el código**, una vez configurado el acceso remoto. Cada comunidad tiene su propio código. Para entrar en otra usa una pestaña independiente con otra membresía.

Para invitar a personas en Internet, usa un dominio, un proxy HTTPS y almacenamiento persistente. El administrador del servidor puede leer las conversaciones. Elige bien al operador y explica a los participantes qué se guarda, cómo salir y con quién contactar. Evita registros de cabeceras, cuerpos y parámetros OAuth. En el proxy conserva el encabezado Host y limita las solicitudes por IP. Las altas y los fallos de acceso pueden compartir el límite interno detrás de un proxy.

Para copiar la base de datos, detén la instancia, conserva una copia protegida del directorio de datos completo y arranca de nuevo. Prueba la restauración en otra carpeta. «Abandonar comunidad» elimina la membresía, sus solicitudes y los intercambios vinculados. Las copias anteriores y los informes guardados por cada miembro tienen su propio ciclo de conservación. El propietario no se puede dar de baja desde el panel. El cierre definitivo de la comunidad corresponde al administrador de la instalación.

## English

**Already invited?** Open the host's address, select “Join” and enter the invite. Save your personal token in a password manager. Participants can use the web app without hosting anything. See [assistant setup](agents.md) for the optional local client.

### Host your own server

1. Use Node.js 24.13+ and run `npm ci` from a checkout. For sample data use `npm run demo`. Stop it before using the same port.
2. Generate a random admin key of at least 32 characters in your password manager. Inject it into the server process as `CREARONDA_ADMIN_KEY`. Keep it private.
3. Run `npm start`. Visit [127.0.0.1:4317](http://127.0.0.1:4317) on that machine. Use this exact host.
4. Select “Create community”. Enter the admin key, a name, allowed languages and your profile. Save your member token when prompted. Browser sessions last for the tab. Neither the admin key nor an invite can recover a lost member token.
5. Copy the invitation from “Community”. Once remote access is configured, send the address and invite privately. Each community has its own code. Use a separate tab and membership to join another circle.

For internet access use a domain, HTTPS reverse proxy and persistent storage. Preserve Host, apply per-IP limits and exclude request bodies, authorization headers and OAuth queries from logs. Behind a proxy, signup limits and failed authentication limits may be shared. The operator can read the stored messages. Explain data use, retention, exit and support to your members before inviting them.

For a consistent backup, stop the process, securely copy the entire data directory, then restart. Test a restore in a different directory. Leaving removes that membership, its requests and related exchanges. Operators must consider backup retention and members must manage their local digests. The owner cannot leave through the panel. Instance administrators manage permanent shutdown.

## Configuration

| Variable | Meaning / Uso |
|---|---|
| `CREARONDA_ADMIN_KEY` | Required for hosting. Only for creating circles. Mínimo 32 caracteres. |
| `HOST` | `127.0.0.1` by default. Keep the port private. |
| `PORT` | `4317` by default. Demo always binds to loopback. |
| `PUBLIC_URL` | Exact HTTPS origin for remote access, e.g. `https://ronda.example.org`. No subpaths. |
| `DATA_DIR` | `./data` relative to the working directory. Persistent local disk with owner-only access. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional pair, server only. |
| `CREARONDA_URL`, `CREARONDA_TOKEN` | Client only. [CLI and MCP](agents.md). |

### Docker

Inyecta `PUBLIC_URL` y `CREARONDA_ADMIN_KEY` en el entorno de Compose con tu gestor de secretos. Compose publica solo en el equipo anfitrión. Configura un proxy HTTPS en ese mismo equipo. Para actualizar, conserva el volumen y haz copia antes de cambiar de versión.

Set `PUBLIC_URL` and `CREARONDA_ADMIN_KEY` through your secret manager. The supplied Compose file only publishes to the host loopback interface. Put an HTTPS proxy on the same host. Back up your volume before upgrading.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Example Caddy configuration · Ejemplo de Caddy

```text
ronda.example.org {
    reverse_proxy 127.0.0.1:4317
}
```

Replace both example origins with the same real domain. Check `GET /api/info` over HTTPS. Expect `"demo":false`. When running directly on the host with a proxy, keep `HOST=127.0.0.1`. Inside the container only, the process binds to `0.0.0.0`.

## Google

**Opcional.** El canal declarado se usa para consultar el feed público aunque carezca de insignia. La insignia indica que la cuenta de Google pudo demostrar el control de ese ID. Si habilitas esta función, registra un cliente OAuth de tipo aplicación web, activa YouTube Data API v3 y configura la pantalla de consentimiento conforme a las condiciones de Google. Autoriza la URL de retorno exacta de abajo. En modo de pruebas añade usuarios autorizados. Para abrir el acceso al público comprueba los requisitos de verificación, marca y privacidad aplicables. La lectura de los vídeos públicos no requiere OAuth.

**Optional.** Declared channels are used for public upload checks even without a badge. To verify ownership, enable YouTube Data API v3, configure the consent screen, create a web application OAuth client and register the exact redirect URI below. Add test users during testing. Review Google's verification, branding and privacy requirements before public use.

- Local · `http://127.0.0.1:4317/oauth/callback`
- Remote · `https://ronda.example.org/oauth/callback` with your host
- Scope · `https://www.googleapis.com/auth/youtube.readonly`

Set both Google variables, restart, then choose “Verify with Google” on your profile. CreaRonda checks `channels.list` with `mine=true`. The challenge expires in ten minutes. The access token is used in memory only. Changing channel clears the badge. Renew after 30 days. One current verified member per channel per community. To disconnect, clear the profile channel, remove permissions in [Google Account](https://myaccount.google.com/permissions) and contact your host if necessary.

[Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) · [YouTube channels.list](https://developers.google.com/youtube/v3/docs/channels/list) · [Developer policies](https://developers.google.com/youtube/terms/developer-policies) · [YouTube terms](https://www.youtube.com/t/terms) · [Google privacy policy](https://policies.google.com/privacy)
