# Contexto completo para retomar Avalamos Tennis

> Documento de handoff para Claude Code y para cualquier persona que retome el proyecto.
> Estado relevado: **24 de agosto de 2026**.
> Repo: `https://github.com/FrancoAceboC/tennis-avalamos.git`
> Rama activa: `main`
> Commit documentado: `2d55f8e4d0424259e1b848fa3aaa412bff244446`

## Cómo usar este documento

Antes de modificar el proyecto:

1. Leer este archivo completo y después `README.md`.
2. Revisar `git status` y preservar cambios ajenos.
3. No ejecutar `supabase/seed.sql` sobre producción salvo que se quiera borrar intencionalmente toda la votación.
4. Mantener las reglas de privacidad y finalización descritas abajo.
5. Cerrar cada cambio ejecutando, como mínimo, `npm run build`.

Este archivo describe el estado del código. No contiene credenciales, nombres de los nueve integrantes, PIN, URL de producción ni IDs del proyecto Supabase/Vercel. Esos datos viven fuera de Git.

## Resumen ejecutivo

Avalamos Tennis es una web privada, mobile-first, para un grupo fijo de nueve amigos. Cada integrante vota en secreto a los 100 primeros jugadores ATP y a las 100 primeras jugadoras WTA de un snapshot determinado.

Cada jugador recibe uno de dos votos:

- `avalo` / “Avalo”;
- `no_avalo` / “No avalo”.

Cada integrante puede votar de a poco, cerrar la app, volver y cambiar votos. Cuando completó los 200 debe finalizar explícitamente su boleta. Al finalizar, ya no puede modificarla. Los votos individuales y resultados grupales permanecen ocultos hasta que los nueve integrantes tengan una boleta realmente completa y finalizada. Solo entonces se revelan los 1.800 votos.

El snapshot actual del ranking es **2026-08-20**. Está grabado en `supabase/seed.sql`, también se establece durante `/setup`, y se muestra/exporta desde `app_settings.ranking_snapshot`.

## Invariantes de negocio que no se deben romper

1. El grupo tiene exactamente nueve integrantes en la implementación actual.
2. La boleta actual contiene exactamente 200 jugadores: ATP 1–100 y WTA 1–100.
3. Antes de finalizar, una persona puede crear o cambiar cualquiera de sus votos.
4. Una boleta solo puede finalizar si tiene un voto por cada jugador existente en `players`.
5. Una boleta completa y finalizada queda bloqueada.
6. Antes de la revelación global, el cliente solo puede recibir:
   - los votos del integrante autenticado;
   - el progreso numérico de cada integrante;
   - quién finalizó;
   - nunca los votos concretos de los demás ni agregados por jugador.
7. Tener 9 avalos en un jugador no revela nada anticipadamente.
8. La revelación ocurre únicamente cuando:
   - hay exactamente `expected_members` miembros activos;
   - todos tienen `finalized_at`;
   - todos conservan exactamente tantos votos como jugadores hay en el padrón.
9. La privacidad se aplica en el servidor, no solo ocultando elementos de UI.
10. La `SUPABASE_SERVICE_ROLE_KEY` nunca debe llegar al navegador ni usar prefijo `NEXT_PUBLIC_`.

## Estado verificado al escribir este handoff

- `main` estaba limpio y sincronizado con `origin/main`.
- Hay diez commits y no hay tags.
- `npm run build` pasó correctamente el 24/08/2026.
- Build verificado con Node `v24.12.0`, npm `11.6.2`, Next.js `16.3.1` y Turbopack.
- TypeScript estricto pasó durante el build.
- No hay tests automatizados ni configuración de CI en el repo.
- `npm run lint` **no funciona actualmente**: Next 16 interpreta `next lint` como un directorio y devuelve `Invalid project directory .../lint`.
- Solo `.env.example` está versionado. El `.env` local está ignorado y no se documentan sus valores.
- `public/assets/` pesa aproximadamente 48 MB; `public/assets/players/`, 46 MB.
- En `public/assets/players/` hay 200 fotos activas y algunos archivos alternativos/anteriores, además del manifest.

## Stack real

- Next.js `^16.3.1`, App Router.
- React y React DOM `^19.1.0`.
- TypeScript `^5.8.0`, `strict: true`, sin emisión.
- Supabase PostgreSQL y `@supabase/supabase-js ^2.111.0`.
- `html2canvas ^1.4.1` para renderizar reportes en el navegador.
- `jspdf ^4.2.1` para PDF multipágina.
- CSS propio en `app/globals.css`; no hay Tailwind ni biblioteca de componentes.
- Despliegue previsto en Vercel.

Nota: `README.md` todavía dice Next.js 15. El `package.json`, lockfile y build reales usan Next.js 16.3.1.

## Mapa de arquitectura

```text
Navegador
  ├─ /login y /setup (Client Components)
  ├─ /rankings (Server Component que exige sesión)
  └─ RankingsClient (estado y UI mobile)
          │ fetch same-origin
          ▼
Next.js Route Handlers
  ├─ sesión firmada HttpOnly
  ├─ validación/autorización
  ├─ privacidad de resultados
  └─ cliente Supabase admin server-only
          │
          ▼
Supabase PostgreSQL
  ├─ app_settings
  ├─ members
  ├─ players
  ├─ votes
  ├─ cast_vote(...)
  └─ finalize_ballot(...)
```

No existe acceso directo del navegador a Supabase. Toda lectura y mutación pasa por Route Handlers del servidor usando la key de servidor.

## Recorrido funcional

### Primera configuración

1. Crear el proyecto Supabase.
2. Ejecutar `supabase/schema.sql`.
3. Ejecutar `supabase/seed.sql` para cargar ATP/WTA.
4. Configurar las variables server-side.
5. Abrir `/setup`.
6. Ingresar nombre del grupo, exactamente nueve nombres, nueve PIN numéricos de 4–8 dígitos y `SETUP_SECRET`.

`POST /api/setup`:

- compara el secreto;
- valida nueve nombres no vacíos y distintos, sin diferenciar mayúsculas/minúsculas en español;
- valida los PIN;
- bloquea una segunda configuración si ya existe algún miembro;
- guarda `expected_members = 9` y snapshot `2026-08-20`;
- hashea cada PIN con `scrypt` y salt aleatorio de 16 bytes.

La protección de “solo una vez” depende de que `members` no esté vacío, no de `app_settings`. Esto permite reintentar si falló la inserción de miembros después de guardar settings.

### Login y sesión

- `/api/members` es público porque alimenta el selector de nombres.
- `/api/login` recibe `memberId` + PIN, verifica miembro activo y hash.
- La sesión es una cookie `tennis_member` HttpOnly, SameSite Lax, Secure en producción y con vida de 90 días.
- Su valor contiene el UUID del miembro y un HMAC-SHA256 firmado con `SESSION_SECRET`.
- La firma se compara con `timingSafeEqual`.
- `/api/logout` borra la cookie.
- `/` redirige a `/rankings` con sesión o a `/login` sin sesión.
- `/rankings` vuelve a validar la sesión en el servidor.

### Votación

La pantalla principal vive casi por completo en `components/RankingsClient.tsx`. Tiene cuatro tabs internos:

- Inicio: hero, estado de revelación, progreso personal, voto rápido, progreso grupal.
- Votar: voto rápido, selector ATP/WTA, buscador, filtros todos/pendientes/votados, listado editable y finalización.
- Grupo: progreso visible de los nueve, sin votos individuales.
- Resultados: bloqueados hasta el final; luego ranking y exportaciones.

`POST /api/votes` llama a la función SQL `cast_vote`:

- toma lock de la fila del miembro (`FOR UPDATE`);
- comprueba miembro y jugador válidos;
- impide votar si la boleta completa ya fue finalizada;
- hace upsert por `(member_id, player_id)`;
- devuelve cantidad de votos del miembro y total de jugadores.

El frontend hace una actualización optimista, pero solo permite un guardado de voto por vez. La coordinación usa:

- `voteInFlightRef` para serializar votos;
- `mutationVersionRef` y `loadSequenceRef` para descartar respuestas de carga viejas;
- `confirmedVotesRef` para que un GET atrasado no pise un voto ya confirmado por POST;
- polling cada 15 segundos fuera del tab `votar`;
- polling suspendido mientras se guarda un voto;
- rollback visual si el POST falla.

No simplificar esta lógica sin reproducir los problemas de carrera que resolvió. Antes existía un bug donde una recarga/polling podía hacer reaparecer al jugador o pisar visualmente el voto recién guardado.

### Finalización y compatibilidad con boletas viejas

`POST /api/finalize` llama `finalize_ballot`.

La función SQL bloquea la fila del miembro, exige que la cantidad de votos coincida exactamente con la cantidad actual de jugadores y recién entonces escribe `finalized_at`.

El botón de finalizar también queda deshabilitado mientras se está guardando el último voto. Esto evita que `finalize_ballot` llegue antes que el POST del voto 200.

Hay una compatibilidad importante: si una boleta tiene un `finalized_at` viejo pero el padrón cambió o se borraron votos, ya no se considera finalizada. Tanto `cast_vote` como el fallback de `/api/votes` pueden reabrirla poniendo `finalized_at = null`. El servidor calcula “finalizado” como timestamp **más** cantidad exacta de votos, nunca solo por el timestamp.

### Lectura y revelación

`GET /api/players` es dinámico, tiene `revalidate = 0` y headers `private, no-store`.

Carga en paralelo miembros, jugadores, settings y todos los votos. Supabase/PostgREST limita normalmente a 1.000 filas por respuesta, pero al final puede haber 1.800 votos. Por eso `loadAllVotes()` pagina explícitamente de a 1.000 y ordena por miembro/jugador. No reemplazarlo por un `.select()` único.

Antes de la revelación, la respuesta construye `myVote` para el usuario actual pero devuelve `avaloCount`, `noAvaloCount` y `results` como `null` para todos los jugadores. Los votos ajenos nunca se incorporan al payload.

Después de la revelación:

- `avaloCount` y `noAvaloCount` quedan disponibles;
- `results` contiene nombre, ID y voto de cada integrante, ordenado por nombre;
- se habilita el detalle por jugador y la exportación.

### Resultados y exportación

La UI permite ver ATP o WTA y ordenar por:

- `Ranking` (default, rank 1–100);
- `Más avalados` (avalo descendente, desempate por ranking original).

El número de posición mostrado en la lista es el índice del orden seleccionado; debajo siempre se conserva el ranking oficial como `ATP #n` o `WTA #n`.

Las exportaciones se generan íntegramente en el navegador:

- CSV separado por `;`, con BOM UTF-8 y primera línea `sep=;` para Excel en configuración regional argentina/española.
- PNG de alta resolución: renderiza las páginas y las concatena verticalmente.
- PDF A4 horizontal multipágina.

Detalles actuales del PDF/PNG:

- 18 jugadores por página para no recortar filas;
- exporta siempre en orden de ranking oficial, independientemente del orden visual elegido;
- columnas con los nueve votos y códigos de integrante formados por las primeras tres letras del primer nombre;
- resumen de más avalado, más rechazado y más dividido;
- `html2canvas` en escala 2;
- JPEG 0.98 y compresión `SLOW` en jsPDF para priorizar calidad;
- espera imágenes, carga/error o timeout de 8 segundos y dos repaints antes de capturar;
- veredicto `AVALADO` solo si `sí > no`; con nueve miembros no hay empate.

## Modelo de datos

### `app_settings`

- Fila única, `id = 1`.
- `group_name`.
- `expected_members`, default 9.
- `ranking_snapshot`, fecha del padrón.

### `members`

- UUID generado por `pgcrypto`.
- Nombre único.
- `pin_hash` con formato `salt:hash`.
- `active`.
- `finalized_at` nullable.
- `created_at`.

### `players`

- ID bigint identity.
- `tour`: ATP o WTA.
- `rank`: 1–100.
- nombre y código de país de tres letras.
- unicidad por `(tour, rank)` y `(tour, name)`.

### `votes`

- PK compuesta `(member_id, player_id)`.
- FKs con cascade delete.
- boolean `vote`: `true` significa avalo; `false`, no avalo.
- timestamps de creación y actualización.
- índices por miembro y jugador.

Las cuatro tablas tienen RLS habilitado y permisos revocados para `anon` y `authenticated`. Las dos funciones de escritura son `SECURITY DEFINER`, fijan `search_path = public`, revocan acceso público y solo se conceden a `service_role`.

## Archivos importantes

| Archivo | Responsabilidad |
| --- | --- |
| `app/page.tsx` | Redirección por sesión. |
| `app/login/page.tsx` | Selector de miembro y PIN. |
| `app/setup/page.tsx` | Configuración inicial de nueve integrantes. |
| `app/rankings/page.tsx` | Gate server-side de sesión. |
| `components/RankingsClient.tsx` | Casi toda la experiencia, estado, votos, polling, resultados. |
| `components/ResultsExportSheet.tsx` | Layout oculto capturado para PDF/PNG. |
| `lib/results-export.ts` | Descargas CSV/PNG/PDF. |
| `lib/session.ts` | Cookie y HMAC. |
| `lib/pins.ts` | Hash/verificación scrypt. |
| `lib/supabase-admin.ts` | Cliente server-only y compatibilidad con keys `sb_secret_`. |
| `lib/types.ts` | Contratos principales del frontend. |
| `lib/flags.ts` | Código país → emoji. |
| `lib/player-images.generated.ts` | Mapa `(tour, rank)` → imagen local. |
| `app/api/players/route.ts` | Payload privado, progreso y revelación. |
| `app/api/votes/route.ts` | Mutación de voto y reapertura de boleta obsoleta. |
| `app/api/finalize/route.ts` | Finalización de boleta. |
| `app/api/setup/route.ts` | Bootstrap de miembros. |
| `app/api/health/supabase/route.ts` | Diagnóstico seguro de entorno/conexión/tablas. |
| `app/api/player-image/route.ts` | Buscador remoto de fotos; actualmente legado/fallback. |
| `supabase/schema.sql` | Tablas, RLS y funciones SQL. |
| `supabase/seed.sql` | Snapshot de 200 jugadores; **resetea votos**. |
| `public/assets/players/manifest.json` | Ruta, origen, URL, bytes, nombre, tour y rank de fotos. |
| `app/globals.css` | Todo el diseño responsive y estilos de exportación. |
| `preview-mobile.html` | Demo visual standalone sin Supabase. No es la app real. |

## Fotos de jugadores

La UI actual usa archivos locales mediante `localPlayerImage(tour, rank)`. No consulta internet al mostrar un jugador.

- Las rutas activas están en `lib/player-images.generated.ts`.
- Los archivos están en `public/assets/players/`.
- `manifest.json` conserva fuente y URL original.
- Si falta una clave, aparece `public/assets/player-placeholder.svg`.
- El mapa se basa en **tour + posición**, no en nombre ni ID de base de datos.

Por esto, una actualización anual debe cambiar coordinadamente:

1. las 200 filas de `supabase/seed.sql`;
2. las 200 imágenes activas;
3. `lib/player-images.generated.ts`;
4. `public/assets/players/manifest.json`;
5. `ranking_snapshot`.

No hay un script generador/descargador versionado en el repo. Habrá que reconstruirlo o hacer el proceso de forma controlada. No asumir que el manifest actual puede regenerarse solo.

Hay archivos alternativos no activos que quedaron de correcciones manuales. Por ejemplo, Daniel Mérida tiene versiones `.jpg`, `.webp` y la activa `atp-040-daniel-merida-wimbledon.png`; Jaime Faria tiene `.jpg` y la activa `.webp`. No borrar alternativas sin comprobar referencias y sin revisar el resultado visual.

`app/api/player-image/route.ts` busca en Wikidata/Wikipedia/Commons y aplica cache larga, pero `RankingsClient` y las exportaciones ya no lo usan. El texto de `README.md` que dice que la votación usa `/api/player-image?name=...` quedó desactualizado.

## Variables de entorno

Partir de `.env.example`:

```env
NEXT_PUBLIC_APP_NAME=Tennis Avalamos
SUPABASE_URL=https://TU-PROYECTO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
SESSION_SECRET=...
SETUP_SECRET=...
```

También se acepta `NEXT_PUBLIC_SUPABASE_URL` por compatibilidad, pero se recomienda `SUPABASE_URL` server-only. La key debe ser Secret (`sb_secret_...`) o la legacy `service_role`; no anon/publishable.

`lib/supabase-admin.ts` tiene un wrapper especial para nuevas keys `sb_secret_`: elimina solamente el `Authorization: Bearer` sintético que versiones de supabase-js podían generar, pero mantiene `apikey`. No quitarlo sin verificar el comportamiento de la versión instalada.

Nunca incluir valores reales en commits, logs, capturas o este archivo.

## Comandos habituales

```bash
npm install
npm run dev
npm run build
npm run start
```

Abrir `http://localhost:3000`.

Diagnóstico con la app levantada:

```text
GET /api/health/supabase
```

Ese endpoint no devuelve la key. Distingue variables faltantes, gateway inaccesible, key incorrecta, tabla `members` ausente y conexión correcta. Si aparece `PGRST205`, ejecutar `schema.sql`; ejecutar `seed.sql` solo con plena conciencia del reset explicado abajo.

Pendiente de mantenimiento: reemplazar el script `lint` por ESLint CLI/configuración compatible con Next 16, porque `next lint` ya no funciona.

## Advertencia crítica: `seed.sql` borra la votación

El principio de `supabase/seed.sql` ejecuta:

```sql
truncate table public.votes;
truncate table public.players restart identity cascade;
update public.members set finalized_at = null;
```

Consecuencias:

- elimina todos los votos;
- reemplaza todo el padrón y reinicia IDs;
- reabre las nueve boletas;
- conserva miembros y PIN;
- conserva el nombre del grupo porque el upsert final solo actualiza `ranking_snapshot` en conflicto.

Este comportamiento sirve para empezar una temporada nueva, pero es destructivo para la temporada anterior. Antes de usarlo en producción, exportar resultados y hacer backup de base de datos. Si se quiere conservar historial de varias temporadas, primero hay que rediseñar el modelo para añadir `season`/`ballot_id`; hoy no existe historial multi-temporada.

## Runbook recomendado para actualizar dentro de un año

### 1. Preservar la temporada anterior

- Confirmar que los nueve finalizaron y exportar ATP/WTA en CSV y PDF.
- Hacer backup de Supabase, incluyendo `app_settings`, `members`, `players` y `votes`.
- Guardar el commit/tag de cierre de temporada.
- Decidir explícitamente si se acepta borrar la votación anterior o si se implementará historial multi-temporada.

### 2. Actualizar dependencias con cuidado

- Crear rama de trabajo.
- Revisar versiones actuales de Node, Next, React, Supabase, html2canvas y jsPDF.
- Actualizar en pasos pequeños.
- Corregir primero el lint.
- Ejecutar build después de cada salto importante.
- Probar exportación en navegador real; el build no valida html2canvas/jsPDF.

### 3. Actualizar rankings y fotos

- Elegir y documentar una fecha única de snapshot.
- Preparar exactamente ATP 1–100 y WTA 1–100.
- Mantener códigos de país compatibles con `lib/flags.ts`; agregar los faltantes.
- Regenerar/editar seed, fotos, mapa y manifest como una sola unidad.
- Verificar que cada clave `ATP:1..100` y `WTA:1..100` exista una sola vez.
- Inspeccionar visualmente fotos dudosas; en 2026 hubo confusiones concretas con Daniel Mérida y Jaime Faria.
- Actualizar cualquier texto hardcodeado de temporada, en especial `TEMPORADA 2026` en `RankingsClient`.
- Actualizar `ranking_snapshot` tanto en seed como en `/api/setup` si se sigue usando un setup nuevo.

### 4. Migrar base

- Ejecutar `schema.sql` primero: es mayormente idempotente.
- Hacer backup inmediatamente antes del seed.
- Ejecutar el seed únicamente si se desea resetear la temporada.
- Confirmar 200 jugadores, ranks únicos y cero votos al iniciar la nueva temporada.
- Confirmar que los miembros quedaron con `finalized_at = null`.

### 5. Prueba funcional mínima

- Sin sesión, `/` lleva a login y `/rankings` no abre.
- PIN incorrecto falla; correcto crea cookie HttpOnly.
- Un usuario puede votar, recargar y conservar el voto.
- Puede cambiar el voto antes de finalizar.
- Dos clics/recargas rápidas no hacen retroceder el estado visual.
- El voto 200 termina de guardarse antes de habilitar finalizar.
- No se puede finalizar con 199.
- Una boleta finalizada no se modifica.
- Con 8/9 finalizados no aparece ningún voto ajeno ni conteo agregado en el JSON de `/api/players`.
- Con 9/9 completos se revelan exactamente 1.800 votos.
- El GET de votos recupera las 1.800 filas, no solo las primeras 1.000.
- Orden Ranking y Más avalados funcionan.
- CSV abre bien en Excel.
- PDF no corta filas, fotos ni footer; deberían salir seis páginas por tour con 18 filas por página.
- PNG contiene todas las páginas.
- Logout borra sesión.

### 6. Cierre

- `npm run build` debe pasar.
- Revisar manualmente en ancho móvil y desktop.
- Probar contra una base de staging si existe.
- Actualizar este `CLAUDE.md`, `README.md`, snapshot y fecha de verificación.
- Crear tag de temporada/despliegue.

## Historial de lo que se hizo

### `d2c260e` — 20/08/2026 — Initial commit

Se creó la aplicación completa: Next/App Router, UI premium mobile-first, autenticación por nombre/PIN, Supabase, schema/seed ATP+WTA, privacidad de resultados, assets y fotos locales, setup, diagnóstico, exportaciones y demo standalone.

### `c472a53` — 20/08/2026 — fix: card player vote bug

Se corrigió la interacción de las cards de voto y el estado visual durante guardado. También se ajustaron CSS y configuración TypeScript generada por Next.

### `1965ebc` — 20/08/2026 — wip

Se reforzó el comportamiento intermedio de la pantalla de votación. Aunque el mensaje es genérico, forma parte de la secuencia que estabilizó el avance de cards.

### `9926307` — 20/08/2026 — fix: vote player

Se corrigieron carreras entre voto optimista, recargas y polling:

- `/api/players` pasó a respuestas explícitamente no cacheables;
- se añadieron secuencias/versiones de mutación;
- se preservan votos POST confirmados ante GET atrasados;
- se detiene polling en el tab de voto;
- se bloquea finalizar mientras se guarda el último voto.

### `9c0ee25` — 21/08/2026 — estados inconsistentes de finalización

- “Finalizado” pasó a significar timestamp + boleta completa.
- Una marca vieja se reabre si cambió el padrón o faltan votos.
- Se añadió fallback equivalente en la API para schemas antiguos.
- El seed limpia `finalized_at` al reiniciar jugadores.

### `9bfde2f` — 24/08/2026 — carga paginada de votos

Se detectó el límite de 1.000 filas de PostgREST. Se implementó `loadAllVotes()` para obtener los 1.800 votos finales en páginas de 1.000. Este arreglo es esencial para progresos y revelación correctos.

### `f0a2a2a` — 24/08/2026 — identificadores en exportación

Los encabezados de miembros del PDF/PNG pasaron de iniciales potencialmente ambiguas a las primeras tres letras del primer nombre. El footer conserva la leyenda completa.

### `b97e14d` — 24/08/2026 — evitar recortes en PDF

Se bajaron las filas por página de 20 a 18.

### `c2b52a8` — 24/08/2026 — fotos y calidad del PDF

- Se corrigieron las fotos activas de Daniel Mérida y Jaime Faria.
- Render de 1.35x a 2x.
- JPEG de 0.90 a 0.98.
- Compresión jsPDF de `FAST` a `SLOW`.

### `2d55f8e` — 24/08/2026 — Mérida y orden de resultados

- Se reemplazó nuevamente la foto activa de Daniel Mérida por la versión Wimbledon correcta.
- Se agregó selector Ranking / Más avalados.
- Ranking original quedó como orden por defecto.

## Decisiones y tradeoffs actuales

- **Server-only Supabase:** más simple para un grupo privado y evita políticas complejas por usuario, a costa de que toda seguridad dependa de los Route Handlers.
- **PIN y cookie propia:** suficiente para nueve amigos, no pretende ser autenticación empresarial.
- **Fotos locales:** carga rápida, estable y exportable; aumenta el repo unos 46 MB y exige mantenimiento anual.
- **Mapa de fotos por ranking:** simple para un snapshot fijo, pero obliga a regenerarlo al cambiar posiciones.
- **Una sola temporada:** simplifica la base, pero `seed.sql` destruye votos anteriores.
- **Export client-side:** evita infraestructura extra, pero requiere memoria del dispositivo y QA manual de navegador.
- **Componente principal grande:** `RankingsClient.tsx` ronda 1.090 líneas. Funciona, pero conviene dividirlo solo con tests/QA para no reintroducir carreras.

## Deuda técnica y riesgos conocidos

1. `npm run lint` está roto con Next 16.
2. No hay tests unitarios, integración ni E2E.
3. No hay workflow CI ni configuración de staging versionada.
4. `README.md` tiene stack y flujo de fotos desactualizados.
5. `RankingsClient.tsx` es grande y concentra demasiadas responsabilidades.
6. `expected_members` existe en DB, pero muchas etiquetas, setup y reportes tienen `9` hardcodeado.
7. El modelo y varias barras asumen 100 ATP + 100 WTA.
8. No hay historial de temporadas ni auditoría/export server-side.
9. No hay script versionado para actualizar fotos/mapa/manifest.
10. El endpoint remoto de fotos agrega código y superficie de red aunque la UI no lo use.
11. No hay rate limiting explícito para PIN/login o setup.
12. No hay recuperación/cambio de PIN desde la UI.
13. La sesión puede durar 90 días; rotar `SESSION_SECRET` invalida todas las sesiones.
14. El setup es inmutable desde la UI después del primer miembro.
15. `tsconfig.tsbuildinfo` está versionado aunque es un artefacto generado.
16. La URL y estado real del deployment, backups y proyecto Supabase no están en Git; verificarlos externamente al retomar.

## Guía para cambios futuros

- Mantener validación tanto en UI/API como en SQL para reglas críticas.
- Tratar el JSON de `/api/players` como frontera de privacidad; inspeccionarlo, no confiar solo en lo visible.
- No eliminar `no-store`, paginación ni reconciliación optimista sin una alternativa probada.
- Si se generaliza la cantidad de miembros, eliminar todos los `9` hardcodeados en setup, copys, porcentajes, exportaciones y resúmenes.
- Si se generaliza el tamaño del ranking, eliminar los `100` y “200” hardcodeados en UI/schema/copy.
- Si se agrega historial, preferir temporadas/boletas inmutables antes que seguir truncando.
- Antes de reemplazar fotos, verificar identidad, encuadre en cards y legibilidad en PDF.
- Para cambios de SQL, pensar en una migración no destructiva; `schema.sql` no sustituye una estrategia de migraciones a largo plazo.

## Qué no se sabe solo mirando el repo

Al retomar, preguntar o verificar fuera de Git:

- URL de producción y proyecto de Vercel.
- Proyecto Supabase activo y región.
- Dónde se guardan backups.
- Nombres/PIN actuales del grupo.
- Si la temporada 2026 llegó a completarse.
- Si ya se exportaron los resultados finales.
- Qué fecha/fuente oficial se usará para el nuevo Top 100.
- Si se quiere conservar historial o comenzar desde cero.

No inventar estos datos ni deducirlos de valores locales ignorados.

## Checklist rápido antes de entregar cualquier cambio

- [ ] No se expusieron secretos ni votos anticipados.
- [ ] Se preservaron las reglas de finalización.
- [ ] Se contemplaron 1.800 votos y paginación.
- [ ] Se probó el caso del último voto.
- [ ] Se verificó móvil.
- [ ] Se verificaron imágenes y fallback.
- [ ] Se probó exportación si fue afectada.
- [ ] `npm run build` pasó.
- [ ] Se documentaron cambios y riesgos nuevos aquí.
