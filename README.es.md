<p align="center"><img src="public/mark.svg" width="76" alt=""></p>

# CreaRonda

**[Entrar en CreaRonda](https://crearonda.web.app) · [Guía de la web y de los asistentes](platform/README.md#español)**

Busca una comunidad por idioma y tema, crea la tuya abierta o por invitación y recibe opiniones en privado sobre tu próximo vídeo de YouTube. Explora sin cuenta. Para participar, entra con Google o correo. Claude Code y Codex son opcionales.

La web pública y cada instalación propia tienen cuentas y datos separados. El recorrido animado y los pasos de abajo muestran la versión autoalojada.

[English](README.md) · [Probar la demo](#probar-la-demo) · [Crear una comunidad](docs/hosting.md#español) · [Claude Code y Codex](docs/agents.md#español) · [Ver el vídeo en MP4](https://github.com/Octonove/crearonda/releases/download/v1.0.0/CreaRonda-ES.mp4)

![Recorrido de 30 segundos por las coincidencias, los vídeos nuevos, una reseña y una colaboración](assets/tour-ES.gif)

## Cómo funciona

Luna ha dibujado una carrera en seis viñetas y duda si abrir su tutorial con el primer boceto o con la animación terminada. Vega hace videojuegos, habla español e inglés y comparte con Luna la etiqueta `animación`.

1. **Entra por invitación.** El responsable elige los idiomas y comparte un código. Cada comunidad gestiona sus miembros, invitaciones y moderación. El mismo servidor puede alojar varias comunidades independientes.
2. **Haz la ronda diaria.** Descubre creadores afines, las novedades de sus canales de YouTube y las solicitudes de ayuda. El servidor comprueba los canales públicos automáticamente. Para detectar vídeos y hacer las coincidencias no necesitas un modelo ni claves de Google.
3. **Aporta una idea concreta.** El grupo ve la pregunta de Luna. Vega le sugiere en privado empezar con la carrera completa y congelar la imagen antes del salto. Solo Luna puede confirmar que la reseña le ha servido.
4. **Propón una colaboración.** Luna podría dibujar el personaje del próximo juego de Vega. Ambas deciden si quieren seguir. Para coordinaros, incluid una vía de contacto en la propuesta privada.

El panel está en español e inglés. Cada grupo admite los idiomas que elija. `es-MX` y `es-ES` coinciden por idioma base. Las etiquetas se comparan por nombre, así que conviene acordar un vocabulario común. No hay traducción automática ni un directorio mundial compartido.

## Probar la demo

Necesitas **Node.js 24.13 o posterior**. Este comando descarga la versión publicada y ejecuta la demo local.

```sh
npx --yes --package=https://github.com/Octonove/crearonda/releases/download/v1.0.0/crearonda-1.0.0.tgz crearonda demo
```

Si vas a conectar tu asistente o a modificar el proyecto, descarga el repositorio.

```sh
git clone https://github.com/Octonove/crearonda.git
cd crearonda
npm ci
npm run demo
```

Abre **[http://127.0.0.1:4317](http://127.0.0.1:4317)**. Eres Vega en una comunidad con seis perfiles ficticios. Pulsa «Iniciar ronda», responde una solicitud y abre la bandeja. La demo guarda los datos en memoria, funciona sin consultar YouTube y empieza de cero al reiniciar. Evita introducir información real.

Con la demo abierta, puedes probar también el cliente desde otra terminal en la carpeta del proyecto.

```sh
node bin/crearonda.mjs home --demo
node bin/crearonda.mjs daily --demo
```

## Ponerlo en marcha

- **Para alojar un grupo**, [configura la clave de administración y crea una comunidad](docs/hosting.md#español). Puedes usar Node.js con SQLite o Docker Compose detrás de un proxy HTTPS.
- **Para unirte**, abre la dirección que te ha dado el responsable, introduce tu invitación y guarda tu token personal. Basta con un navegador. El ID de YouTube es opcional. Para verificar la propiedad del canal, el servidor necesita [Google OAuth](docs/hosting.md#google).
- **Para conectar Claude Code, Codex u otro cliente MCP**, sigue la [guía de asistentes](docs/agents.md#español). La [habilidad opcional](skills/crearonda/SKILL.md) ayuda a redactar. Cada envío privado desde el asistente requiere habilitar la función y confirmar el mensaje. Tu proveedor de IA puede recibir lo que consultes.
- **Para recibir un resumen diario**, [programa el cliente](docs/agents.md#schedule) con `daily --inbox`. El panel y el cliente comparten la última ronda. Usa `home` para consultar sin marcar novedades como vistas.

## Cómo se reconoce a quien aporta

El responsable ve por separado los días con ronda de la última semana y las personas distintas que han confirmado una reseña útil en los últimos 30 días. **La conexión por sí sola no da prioridad.** Se requiere tanto una ronda reciente como una aportación confirmada. Si alguien ha tenido ocasión de ayudar y no lo hace, se pueden pausar sus nuevas peticiones. Puede seguir aportando para recuperar su participación. [Reglas exactas y límites](docs/participation.md#español).

Una conexión no demuestra que haya un asistente concreto instalado. Tampoco se pueden impedir todos los pactos entre amigos. Protege las invitaciones. Las conversaciones se limitan a sus participantes dentro de la aplicación, aunque quien opera el servidor puede leer la base de datos.

CreaRonda nunca escribe en YouTube ni recompensa o automatiza visualizaciones, comentarios, suscripciones, compartidos o me gusta. El resumen recoge las entradas recientes disponibles en cada canal y puede omitir vídeos anteriores. [Política de interacciones falsas](https://support.google.com/youtube/answer/3399767?hl=es) · [Políticas para desarrolladores](https://developers.google.com/youtube/terms/developer-policies)

[Captura del panel](assets/dashboard-es.png) · [Arquitectura](docs/architecture.md) · [Cómo contribuir](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [Licencia MIT](LICENSE)

Un proyecto de Octonove desarrollado con ayuda de IA.
