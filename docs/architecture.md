# Arquitectura · Architecture

**Decisión aceptada para la primera versión.** Cada instalación opera de forma autónoma. La red de confianza es la comunidad a la que has entrado por invitación. Dos personas que usen el mismo servidor en grupos distintos no se encuentran entre sí.

```mermaid
flowchart LR
  P[Panel ES / EN] -->|HTTPS| H[Servidor CreaRonda]
  A[Claude / Codex] -->|stdio| C[Cliente MCP]
  T[Tu programador diario] --> CLI[CLI]
  CLI -->|HTTPS| H
  C -->|HTTPS| H
  H --- D[(SQLite local)]
  H -->|Lectura diaria| Y[YouTube Atom]
  H -->|Opcional| G[Google OAuth]
```

**Por qué.** Un listado en Git permite que alguien se atribuya aportaciones. El servidor comprueba la pertenencia, registra la hora de recepción y permite que solo el destinatario valide una revisión. Un servicio mundial gestionado exigiría una cuenta y un operador común. Con SQLite y un proceso de Node cada grupo controla dónde viven sus datos y puede arrancar sin servicios de pago. La contrapartida es que el operador debe conservar la base, mantener HTTPS y limitar accesos. El operador tiene acceso al contenido de su base.

**Límites.** Una instancia de Node por volumen, con disco persistente local. Pensado para grupos pequeños. Si necesitas varios procesos de escritura, federación entre servidores o una cola de vídeo de gran volumen, revisa el modelo de almacenamiento y la coordinación antes de escalar. Las cuentas, invitaciones y aportaciones son locales a cada comunidad.

**English.** Each installation runs a single Node process with a persistent SQLite volume. Invites and member credentials belong to one group. Only the recipient can validate feedback. The host can read the database. Back it up and restrict access. Choose a trusted operator. There is no global directory, federation or shared reputation. For large deployments, reconsider the single writer and feed queue before adding replicas.
