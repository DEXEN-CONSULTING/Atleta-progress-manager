# Deploy

---

## Local (desarrollo)

Ver [setup.md](./setup.md) para el flujo completo. Resumen rápido:

```bash
docker compose up -d          # PostgreSQL
pnpm install                  # dependencias
pnpm db:generate              # genera migraciones
pnpm db:migrate               # aplica migraciones
pnpm dev:api                  # terminal 1 — API en :3001
pnpm dev:web                  # terminal 2 — Web en :3000
pnpm db:seed                  # terminal 3 — datos de ejemplo (API debe estar corriendo)
```

---

## Producción

### Servicios

| Componente | Plataforma | Notas |
|---|---|---|
| Base de datos | Railway (PostgreSQL plugin) | Gestionado por Railway |
| API (Fastify) | Railway | Usa el `Dockerfile` de `apps/api/` |
| Web (Next.js) | Vercel | Deploy automático desde `apps/web/` |

---

## Deploy de la base de datos en Railway

1. Crear un nuevo proyecto en [railway.app](https://railway.app)
2. **Add Service → Database → PostgreSQL**
3. Una vez creado, ir a la pestaña **Connect** del servicio PostgreSQL
4. Copiar la variable `DATABASE_URL` (formato `postgresql://...`)

---

## Deploy de la API en Railway

### Primera vez

1. En el mismo proyecto de Railway: **Add Service → GitHub Repo**
2. Seleccionar el repositorio `cmw-atleta`
3. En **Settings → Build**:
   - **Root Directory**: `/` (raíz del monorepo)
   - **Dockerfile Path**: `apps/api/Dockerfile`
4. En **Settings → Deploy**:
   - **Start Command**: dejar vacío (lo toma del `CMD` del Dockerfile)

### Variables de entorno en Railway

Ir a la pestaña **Variables** del servicio API y agregar:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Copiar del servicio PostgreSQL de Railway |
| `BETTER_AUTH_SECRET` | String aleatorio seguro (mín. 32 caracteres) |
| `BETTER_AUTH_URL` | URL pública del **web** (ej. `https://atleta.vercel.app`) — ver nota abajo |
| `WEB_URL` | URL pública del web (ej. `https://atleta.vercel.app`) |
| `PORT` | `3001` |
| `NODE_ENV` | `production` — ya la fija el `Dockerfile` (`ENV NODE_ENV=production`), no hace falta agregarla en Railway. De ella dependen el ocultamiento de errores internos (mensaje/stack) en tRPC (`apps/api/src/trpc.ts`) y el enmascarado de emails/enlaces con token en `apps/api/src/auth.ts` |
| `RESEND_API_KEY` | API key de Resend |
| `FROM_EMAIL` | Dirección de envío verificada (ej. `noreply@tudominio.com`) |
| `ADMIN_ACCESS`, `ADMIN_EMAILS` | *(Opcional)* Despliegue con aprobación por administrador (p. ej. el entorno de un cliente sin Telegram). `ADMIN_ACCESS=true`: toda cuenta nueva, también la de Google, queda pendiente hasta que se apruebe en `/admin`. `ADMIN_EMAILS`: correos administradores (el primero se crea así: se registra con ese correo y entra aprobado). Ver [feature-flags.md](feature-flags.md) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET` | *(Opcional)* Bot de administración mientras no haya dominio en Resend. Crea el bot con @BotFather (token), obtén tu id con @userinfobot (chat id) y define un string aleatorio como secreto. Con ellas, cada registro con correo llega a Telegram con botones Aprobar/Rechazar (aprobar = marcar `email_verified`), y cada solicitud de recuperar contraseña llega con el enlace para que lo reenvíes. La API registra sola el webhook (`BETTER_AUTH_URL/api/telegram/webhook`) al arrancar en producción. Sin ellas se usan correos de Resend. Google no pasa por aquí |
| `GOOGLE_CLIENT_ID` | *(Opcional)* Client ID del OAuth 2.0 de Google Cloud Console. Sin él, el login con Google se desactiva |
| `GOOGLE_CLIENT_SECRET` | *(Opcional)* Client Secret del OAuth 2.0 de Google Cloud Console |
| `SEED_DEMO_DATA` | `true` para sembrar cuentas de prueba + catálogo de ejercicios al arrancar (idempotente). `false` en producción real |
| `SEED_DEMO_MULTISPORT` | `true` para sembrar además el equipo demo multideporte **Demo Club Triatlón** (15 atletas, rutinas, planes, sesiones de ~10 semanas atrás a 8 adelante con casos de atención —faltas y RPE alto/bajo—, zonas, temporada completa de −16 a +20 semanas con fases transición/base/construcción/específica/competencia, ~20 competencias pasadas con resultados en las notas y próximas A/B/C, y tests) y un coach vacío. Nunca por defecto; independiente de `SEED_DEMO_DATA` (la fuerza usa su catálogo de ejercicios si ya está sembrado). Idempotente; las fechas se regeneran relativas a hoy cuando los datos quedan viejos (`packages/db/src/seed/demo-multisport.ts`) |
| `GEMINI_API_KEY` | *(Opcional)* Reportes de progreso con IA |
| `OPENAI_API_KEY` | *(Opcional)* Botón "Completar con IA" al crear ejercicios |
| `API_PUBLIC_URL` | URL pública de **esta API** (ej. `https://api-production-85b2.up.railway.app`). Obligatoria para el conector MCP: con ella se arman la URL del conector (`<API>/mcp`) y el Protected Resource Metadata. Ver [mcp.md](./mcp.md) |
| `MCP_RESOURCE_URL` | *(Opcional)* Identificador del recurso OAuth y URL del conector. Por defecto `${API_PUBLIC_URL}/mcp` |
| `MCP_ALLOWED_ORIGINS` | *(Opcional)* Orígenes de navegador permitidos en `/mcp` además de `WEB_URL`, separados por comas (ej. `http://localhost:6274` para MCP Inspector). Cualquier otro `Origin` recibe 403 |
| `FEATURE_MCP_USERS` | Allowlist del flag `mcp` (conector MCP y página "Conectar IA"). Ver [feature-flags.md](./feature-flags.md) |
| `FEATURE_TRAINING_PLANS_USERS` | Allowlist del flag `training_plans` (planes multi-semana; requiere `scheduled_sessions`) |
| `FIREBASE_SERVICE_ACCOUNT` | *(Opcional)* JSON de la cuenta de servicio de Firebase (tal cual o en base64) para las notificaciones push de la app móvil. Sin él no se envía ningún aviso. Ver [notificaciones.md](./notificaciones.md) |
| `TRUST_PROXY` | *(Opcional)* Cuántos proxies propios hay delante de la API para calcular la IP del cliente (límites de tasa de login y OAuth). Sin valor: `1` en producción (el edge de Railway), que es lo correcto en Railway; no lo subas a `2`. Ver [IP del cliente y TRUST_PROXY](#ip-del-cliente-y-trust_proxy) |
| `WEB_PROXY_SECRET` | Secreto compartido con el web (**el mismo valor en Railway y en Vercel**). Genéralo con `openssl rand -hex 32`. El web firma con él las peticiones que reenvía a la API (`/api/auth/*`, `/.well-known/*` y su consulta de sesión) y la API toma entonces la IP real del usuario para los límites de login. Sin él, la API reenvía `X-Forwarded-For` tal cual (como antes del conector): los logins funcionan, pero quien llame directo a la API puede evadir los límites rotando ese header; la API avisa al arrancar. Ver [IP del cliente y TRUST_PROXY](#ip-del-cliente-y-trust_proxy) |

> **Videos:** ya no se usa Cloudflare Stream (se eliminaron `CF_ACCOUNT_ID` y `CF_STREAM_API_TOKEN`). Los ejercicios guardan el ID de un video de YouTube; no hay almacenamiento ni costo por video.

> **Conector MCP (OAuth):** el servidor de autorización es better-auth, con issuer `${BETTER_AUTH_URL}/api/auth` (el **web**). Los clientes de IA leen su metadata en `<WEB>/.well-known/oauth-authorization-server/api/auth`, que el web reenvía a la API con el rewrite `/.well-known/:path*` de `apps/web/next.config.ts`; el endpoint `/mcp` y su metadata (`/.well-known/oauth-protected-resource/mcp`) se sirven directo en la API. En Vercel solo hace falta `WEB_PROXY_SECRET` (el mismo de la API), para que los límites de tasa usen la IP real del usuario.

> **`BETTER_AUTH_URL` debe ser la URL del web, no de la API.** El web proxea `/api/auth/*` hacia la API. El estado OAuth se almacena en una cookie del dominio web — si el callback apunta directamente a la API (diferente dominio), la cookie no existe y Google devuelve `state_mismatch`. Apuntando al web, el callback pasa por el proxy y la cookie está disponible.

### IP del cliente y `TRUST_PROXY`

better-auth limita por IP el login, el registro y los endpoints OAuth del conector MCP (`/oauth2/register` 20/h,
`/oauth2/token` 30/min; solo en producción). Toma la IP del **primer** valor de `X-Forwarded-For`, que escribe el
propio cliente: sin más, bastaba con rotar ese header para evadir los límites. Por eso el proxy `/api/auth/*` de la
API (`apps/api/src/app.ts`) reescribe `X-Forwarded-For` con un único valor, `req.ip`, que Fastify calcula con
`trustProxy` a partir de `TRUST_PROXY` (`apps/api/src/lib/client-ip.ts`):

| Valor | Significado |
|---|---|
| *(vacío)* | `1` con `NODE_ENV=production`; `false` fuera de producción (local y pruebas: IP del socket) |
| `N` (número) | Confía en los últimos N saltos: la IP es el valor N-ésimo contando desde el final del header |
| `false` / `0` | No confía en `X-Forwarded-For`: la IP es la del socket (API expuesta sin proxy) |
| `true` | Confía en todo el header. **Inseguro** si la API es accesible desde internet |
| `10.0.0.0/8,…` | Lista de IPs/CIDR de proxies de confianza |

**Por qué `1` por defecto en producción.** En Railway siempre hay exactamente un proxy propio delante de la API, su
edge, y agrega al final de `X-Forwarded-For` la IP que lo contactó. Ese último valor no lo controla el cliente; lo
que el cliente ponga antes se ignora. Con `1`:

- **Cliente → API directo** (conectores MCP, apps, cualquier llamada a `API_PUBLIC_URL`): la IP es la real del
  cliente. Es el camino de un atacante, y ahí el límite no se evade.
- **Navegador → web → API** (`/api/auth/*` y `/.well-known/*` pasan por el rewrite de `apps/web/next.config.ts`,
  en Vercel o en el servicio web de Railway): Vercel pone la IP real del usuario en `X-Forwarded-For` y el edge de
  la API agrega la IP de salida del web. Con `1` a secas, la IP que vería better-auth es la **del web**: todos los
  usuarios del web compartirían el límite de `/sign-in` y `/sign-up` (3 cada 10 s por IP en better-auth 1.6.9) y
  con unos pocos logins simultáneos aparecerían 429. Para eso está `WEB_PROXY_SECRET` (abajo).

**No uses `TRUST_PROXY=2`** aunque el web sea un salto más: daría la IP real a quien entra por el web, pero la API
también es pública (el conector MCP y la app móvil llaman directo), y en una llamada directa el valor N-ésimo desde
el final lo escribe el cliente, que volvería a poder rotarlo. Fuera de Railway, ajusta el número a los proxies
propios que haya delante (p. ej. `0` si la API se expone sin proxy).

#### `WEB_PROXY_SECRET`: el web firma lo que reenvía

El middleware del web (`apps/web/src/middleware.ts`) agrega `x-atleta-web-proxy: <WEB_PROXY_SECRET>` a las
peticiones que reescribe a la API (`/api/auth/*`, `/.well-known/*`) y a su propia consulta de sesión
(`/api/auth/get-session`, a la que además pasa el `X-Forwarded-For` del usuario). Antes borra cualquier
`x-atleta-web-proxy` que mande el navegador. El secreto no es `NEXT_PUBLIC_`: solo existe en el servidor y nunca
llega al navegador.

La API, en el proxy `/api/auth/*`, compara el header con su `WEB_PROXY_SECRET` en tiempo constante. Si coincide,
confía en **un salto más** que `TRUST_PROXY`: la IP del cliente es el valor de `X-Forwarded-For` anterior a la IP del
web, es decir, la que puso Vercel. Si no coincide, o la API no tiene secreto, se usa `req.ip` como siempre: quien
llama directo a la API (conector MCP, app móvil, un atacante) sigue sin poder elegir su IP. El header se quita
siempre antes de pasar la petición a better-auth.

Configúralo así (mismo valor en los dos lados):

```bash
openssl rand -hex 32
```

- **Railway → servicio API → Variables:** `WEB_PROXY_SECRET=<valor>`.
- **Vercel → Settings → Environment Variables:** `WEB_PROXY_SECRET=<valor>` (Production, y Preview si las previews
  usan la misma API). Haz un redeploy del web para que lo tome.

Sin `WEB_PROXY_SECRET` en la API, el proxy `/api/auth/*` reenvía `X-Forwarded-For` tal cual (comportamiento previo
al conector): no bloquea logins legítimos, pero los límites se pueden evadir llamando directo a la API; con
`NODE_ENV=production` registra un warning al arrancar. Si la API lo tiene y el web no (o los valores difieren), los
logins por el web comparten el límite de la IP de salida del web: **configúralo primero en Vercel y redespliega el web,
después en Railway**. Para rotarlo, quítalo de Railway, cambia el valor en Vercel y vuelve a ponerlo en Railway.

### Base de datos: primer despliegue con los scripts SQL

En `packages/db/sql/` hay 4 scripts **idempotentes** (se pueden ejecutar más de una vez sin duplicar nada), listos para pegar en Railway → servicio PostgreSQL → pestaña **Data → Query**, o para correr con `psql`:

| Orden | Archivo | Contenido |
|---|---|---|
| 1 | `01_schema.sql` | Esquema completo. Registra la migración en `drizzle.__drizzle_migrations`, así la API no intenta recrear las tablas al arrancar |
| 2 | `02_catalogs.sql` | Grupos musculares, músculos y equipamiento (incluye calistenia) |
| 3 | `03_accounts.sql` | Equipos **Neo** y **Demo Resistencia** y cuentas de prueba verificadas (ver tabla abajo) |
| 4 | `04_exercises.sql` | Catálogo público de 638 ejercicios con video de YouTube (calistenia, gimnasio, halterofilia, movilidad, pilates…) de la cuenta del sistema `coach@atleta.com` + una rutina de ejemplo |

```bash
# Con psql y la DATABASE_URL pública de Railway (pestaña Connect del servicio PostgreSQL)
for f in packages/db/sql/0*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
```

**Cuentas de prueba** (cámbialas o bórralas antes de abrir la app al público):

| Correo | Contraseña | Rol en equipo Neo |
|---|---|---|
| `coach@atleta.com` | `12345678` | Sin equipo — cuenta del sistema, dueña del catálogo público de ejercicios |
| `arturogomezgz04@gmail.com` | `admin` | Coach (arma rutinas con los ejercicios públicos) |
| `tester@gmail.com` | `12345678` | Atleta |
| `abuela@gmail.com` | `12345678` | Atleta (perfil de pruebas de accesibilidad) |
| `coach.resistencia@gmail.com` | `12345678` | Coach del equipo **Demo Resistencia** (multideporte; con rutinas de natación y carrera de ejemplo) |
| `atleta.natacion@gmail.com` | `12345678` | Atleta de Demo Resistencia (zonas de natación de ejemplo) |
| `atleta.triatlon@gmail.com` | `12345678` | Atleta de Demo Resistencia (zonas de carrera de ejemplo) |
| `coach.club@atleta.com` | `12345678` | Coach (Mariana Ortiz) del equipo multideporte **Demo Club Triatlón**, con 15 atletas `atleta01.club@atleta.com` … `atleta15.club@atleta.com` (misma contraseña). Requiere `SEED_DEMO_MULTISPORT=true` |
| `coach.nuevo@atleta.com` | `12345678` | Coach vacío (Coach Nuevo) con el equipo "Mi equipo" multideporte sin atletas ni datos, para probar el primer uso. Requiere `SEED_DEMO_MULTISPORT=true` |

**Aviso:** con `SEED_DEMO_DATA=true` (y al ejecutar `03_accounts.sql`) la contraseña de todas estas cuentas se restablece en cada arranque (se borra y vuelve a crear su credencial), y las contraseñas son públicas en el repo. No uses esos correos con datos reales ni dejes `SEED_DEMO_DATA` activo en producción.

Las cuentas de Demo Resistencia solo muestran su contenido con el flag `endurance` activo (ver `docs/multideporte/HANDOFF.md`).

> Si la base se sembró antes con otra cuenta como dueña de los ejercicios (el coach o `calixpert@gmail.com`), `04_exercises.sql` los transfiere a `coach@atleta.com` conservando sus IDs. Si existe la cuenta `calixpert@gmail.com`, `03_accounts.sql` la renombra a `coach@atleta.com`.

> Si una base anterior tenía la cuenta `chinita@gmail.com`, `03_accounts.sql` la renombra a `tester@gmail.com`.

Alternativa sin consola SQL: con `SEED_DEMO_DATA=true` la API ejecuta el migrador de Drizzle + los scripts 02–04 al arrancar.

**Regenerar los scripts** después de cambiar el schema o el dataset de ejercicios (`packages/db/data/calisthenics-exercises.json` y `packages/db/data/exercises/*.json`, uno por canal de YouTube):

```bash
pnpm --filter @atleta/db generate        # nueva migración en src/migrations
pnpm --filter @atleta/db build-sql       # valida el catálogo (nombres y videos únicos, músculos/equipamiento válidos) y reescribe packages/db/sql/*.sql
pnpm --filter @atleta/db verify-videos   # comprueba vía oEmbed que cada video exista y se pueda embeber
```

> ⚠️ La migración base `0000_youtube_baseline.sql` reemplaza al historial anterior (0000–0008). Está pensada para una **base de datos nueva**. No la apliques sobre la base del entorno `testing` anterior sin recrearla.

### Migraciones en producción

La API aplica las migraciones pendientes al arrancar. Para correrlas manualmente hay dos opciones:

**Opción A — Railway CLI (recomendado):**
```bash
# Instalar Railway CLI
npm install -g @railway/cli

# Login
railway login

# Correr migraciones apuntando a la BD de producción
railway run --service <nombre-servicio-api> pnpm db:migrate
```

**Opción B — Variable temporal:**
1. Agregar `DATABASE_URL` de producción a `packages/db/.env` localmente (no commitear)
2. Correr `pnpm db:migrate` desde local
3. Eliminar el valor de `packages/db/.env`

---

## Deploy del Web en Vercel

### Primera vez

1. Ir a [vercel.com](https://vercel.com) → **Add New Project**
2. Importar el repositorio `cmw-atleta`
3. En la configuración del proyecto:
   - **Framework Preset**: Next.js
   - **Root Directory**: `apps/web`
   - **Build Command**: `next build` (default)
   - **Output Directory**: `.next` (default)

### Variables de entorno en Vercel

Ir a **Settings → Environment Variables** y agregar:

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL pública de la API en Railway (ej. `https://atleta-api.railway.app`) |
| `WEB_PROXY_SECRET` | El **mismo** valor que en la API de Railway (`openssl rand -hex 32`). Solo servidor (sin `NEXT_PUBLIC_`): el middleware firma con él lo que reenvía a la API para que los límites de login usen la IP real del usuario. Ver [WEB_PROXY_SECRET](#web_proxy_secret-el-web-firma-lo-que-reenvía) |

---

## Flujo de actualizaciones

### Código

```
git push origin main
  │
  ├── Railway detecta el push → rebuild automático de la API
  └── Vercel detecta el push  → rebuild automático del Web
```

### Cambios de schema (migraciones)

Cada vez que se modifica `packages/db/src/schema/`:

```bash
# 1. Generar migración
pnpm db:generate

# 2. Commitear el archivo generado en packages/db/src/migrations/
git add packages/db/src/migrations/
git commit -m "migration: <descripcion>"

# 3. Aplicar en producción antes o después del deploy
railway run --service api pnpm db:migrate
```

> Aplicar la migración **antes** del deploy si es aditiva (nueva tabla, nueva columna nullable).
> Aplicar la migración **después** del deploy si elimina columnas que el código actual todavía usa.

---

---

## Configuración de Resend (email transaccional)

### Testing (sin dominio propio)
- Usar `FROM_EMAIL=onboarding@resend.dev`
- Solo puede enviar emails **al correo con el que te registraste en Resend**
- Suficiente para probar el flujo completo

### Producción (con dominio propio)
1. Entrar a [resend.com](https://resend.com) → **Domains → Add Domain**
2. Añadir los registros DNS que Resend indica (DKIM + SPF + DMARC) en tu proveedor de dominio
3. Verificar el dominio (puede tardar hasta 48h, normalmente minutos)
4. Crear una API key en **API Keys → Create API Key**
5. Configurar `FROM_EMAIL=noreply@tudominio.com` y `RESEND_API_KEY=re_xxxx` en Railway

---

## Configuración de Google OAuth

### Consideraciones por ambiente

Google OAuth requiere un **redirect URI registrado exacto**. Hay dos estrategias:

**Opción A — Un solo OAuth Client con múltiples URIs (más simple):**
- En Google Cloud Console → el mismo client → añadir URIs de testing y producción
- Las URIs deben apuntar al **web**, no a la API (ver nota en variables de entorno)

**Opción B — Un OAuth Client por ambiente (más limpio):**
- Client "atleta-testing" con la URI de testing
- Client "atleta-production" con la URI de producción
- Variables distintas por ambiente en Railway

### URIs a registrar

| Ambiente | URI de redirect |
|---|---|
| Local | `http://localhost:3000/api/auth/callback/google` |
| Testing | `https://web-testing-a80a.up.railway.app/api/auth/callback/google` |
| Producción | `https://<url-web-prod>/api/auth/callback/google` |

> La URI **siempre apunta al web**, no al API. El web proxea el callback a la API internamente.

### Modo test vs verificado

- **Modo test** (por defecto): solo pueden autenticarse los emails añadidos como "usuarios de prueba" en la pantalla de consentimiento. Gratuito e indefinido.
- **Modo producción**: cualquier cuenta de Google puede autenticarse. Requiere verificación de la app por Google (proceso de revisión). Necesario cuando se abre a usuarios reales.

Para solicitar verificación: Google Cloud Console → OAuth consent screen → **Publicar app**.

---

## Checklist de primer deploy a producción

### Infraestructura
- [ ] PostgreSQL creado en Railway y `DATABASE_URL` copiada
- [ ] Servicio API creado en Railway apuntando al `Dockerfile`
- [ ] Migraciones aplicadas en la BD de producción (`railway run pnpm db:migrate`)
- [ ] Servicio Web creado en Vercel apuntando a `apps/web`

### Variables de entorno
- [ ] `DATABASE_URL` en Railway (API)
- [ ] `BETTER_AUTH_SECRET` en Railway (API) — string aleatorio distinto al de testing
- [ ] `BETTER_AUTH_URL` en Railway (API) — URL del **web** de producción
- [ ] `WEB_URL` en Railway (API) — URL del web de producción
- [ ] `NEXT_PUBLIC_API_URL` en Vercel (Web) — URL de la API en Railway
- [ ] `WEB_PROXY_SECRET` en Railway (API) **y** en Vercel (Web) — mismo valor, `openssl rand -hex 32`
- [ ] `ANTHROPIC_API_KEY` en Railway (API)
- [ ] `API_PUBLIC_URL` en Railway (API) — URL pública de la API (conector MCP)
- [ ] `FEATURE_MCP_USERS` en Railway (API) — si el conector MCP se habilita

### Resend
- [ ] Dominio verificado en Resend
- [ ] `RESEND_API_KEY` en Railway (API)
- [ ] `FROM_EMAIL` en Railway (API) con dirección del dominio verificado

### Google OAuth
- [ ] URI de producción añadida en Google Cloud Console
- [ ] `GOOGLE_CLIENT_ID` en Railway (API)
- [ ] `GOOGLE_CLIENT_SECRET` en Railway (API)
- [ ] App de Google publicada (si se abre a usuarios fuera de la lista de test)

### Verificación final
- [ ] Login con email + contraseña funciona
- [ ] Email de verificación llega y el link redirige al dashboard
- [ ] Login con Google funciona
- [ ] Reset de contraseña funciona
- [ ] Conector MCP: `<WEB>/.well-known/oauth-authorization-server/api/auth` y `<API>/.well-known/oauth-protected-resource/mcp` responden JSON (el `issuer` debe ser exactamente `<WEB>/api/auth`), `POST <API>/mcp` sin token responde 401 con `WWW-Authenticate`, y un cliente (MCP Inspector o Claude) completa el login y el consentimiento (checklist en [mcp.md](./mcp.md))
