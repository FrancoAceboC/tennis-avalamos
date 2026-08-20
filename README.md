# 🎾 Avalamos Tennis

Web privada mobile-first para 9 amigos que votan el Top 100 ATP + Top 100 WTA con **✅ Avalo / ❌ No avalo**.

La UI nueva replica el concepto premium del mockup: dark mode, verde lima, hero con imágenes IA, glass cards, animaciones, progreso circular, navegación inferior y una pantalla de revelación.

## Regla definitiva de la votación

- Cada integrante entra con **nombre + PIN**.
- Cada persona tiene una boleta de **200 jugadores**.
- Puede votar de a poco, salir y continuar otro día: todo queda persistido en Supabase.
- Hasta finalizar puede cambiar cualquiera de sus 200 votos.
- Cuando llega a `200/200`, aparece **Finalizar votación**.
- Al finalizar, sus 200 votos quedan bloqueados.
- Antes del final global, el grupo solo puede ver el **progreso** de los demás, nunca qué votaron.
- Los resultados permanecen cerrados aunque un jugador tenga 9 votos.
- Recién cuando los **9 integrantes finalizaron sus 200 votos** se desbloquean los **1.800 votos** y el ranking grupal.

## Preview rápida sin instalar nada

Abrí `preview-mobile.html` en cualquier navegador. Es una demo standalone del diseño mobile premium y permite tocar Avalo / No avalo para ver las interacciones.

No usa base de datos: es solo para probar visualmente la interfaz.

## Stack real

- Next.js 15 (App Router)
- React 19
- Supabase PostgreSQL
- Vercel
- Cookie HttpOnly firmada para la sesión del grupo
- `service_role` de Supabase exclusivamente del lado del servidor

## 1. Crear Supabase

1. Crear un proyecto gratuito en Supabase.
2. Abrir **SQL Editor**.
3. Ejecutar `supabase/schema.sql`.
4. Ejecutar `supabase/seed.sql` una sola vez para cargar los 200 jugadores.

Si ya habías ejecutado la versión anterior del schema, podés ejecutar de nuevo `schema.sql`: agrega `finalized_at` y reemplaza la función anterior de voto por la lógica de boleta completa.

## 2. Variables de entorno

Copiar `.env.example` a `.env.local`:

```bash
cp .env.example .env.local
```

Completar:

```env
SUPABASE_URL=https://TU-PROYECTO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
SESSION_SECRET=un-secreto-largo-y-aleatorio
SETUP_SECRET=otro-codigo-que-solo-vos-conozcas
```

`SUPABASE_URL` es la opción recomendada. Por compatibilidad, el backend también acepta `NEXT_PUBLIC_SUPABASE_URL` si ya la habías configurado así. La `SUPABASE_SERVICE_ROLE_KEY` debe ser una Secret/Service Role key y nunca debe llevar el prefijo `NEXT_PUBLIC_`.

Si `/setup` muestra que faltan tablas, ejecutá primero `supabase/schema.sql` y después `supabase/seed.sql` en **Supabase → SQL Editor**.

Para generar `SESSION_SECRET`:

```bash
openssl rand -hex 32
```

## 3. Ejecutar local

```bash
npm install
npm run dev
```

Abrir `http://localhost:3000`.

## 4. Configurar los 9 integrantes

En `/setup`:

- nombre del grupo;
- exactamente 9 nombres;
- un PIN numérico de 4 a 8 dígitos para cada uno;
- el valor de `SETUP_SECRET`.

## Seguridad de los resultados

El frontend nunca recibe los votos de los demás mientras el grupo no haya terminado.

`GET /api/players` sí puede consultar los votos desde el servidor con la `service_role`, pero antes de `9/9 finalizados` la respuesta solamente contiene:

- tus propios votos;
- progreso de cada integrante (`137/200`, `200/200`, etc.);
- cantidad de integrantes finalizados.

Los votos individuales de los demás se agregan a la respuesta únicamente cuando los 9 integrantes tienen `finalized_at`.

`cast_vote()` impide modificar una boleta después de finalizarla y `finalize_ballot()` solo permite finalizar cuando el integrante tiene voto para todos los jugadores existentes.

## Diseño

Assets IA incluidos en `public/assets/`:

- `hero-players.jpg`
- `player-feature.jpg`
- `reveal-stadium.jpg`

La interfaz no es una captura: los botones, cards, progresos, navegación y resultados son componentes React reales. Las imágenes son únicamente decorativas.

## Fotos reales de jugadores

La pantalla de votación usa una foto individual para cada jugador mediante `/api/player-image?name=...`. El endpoint busca primero la página exacta del jugador en Wikipedia (EN/ES), luego una búsqueda de tenis y finalmente Wikimedia Commons. Las respuestas llevan caché CDN larga, por lo que en producción las fotos no se consultan desde cero en cada visita. Si no existe ninguna foto utilizable, se muestra un placeholder neutro de tenis.

## Diagnóstico de Supabase

Con la app corriendo, abrí `/api/health/supabase` en el navegador. No expone ninguna key y permite distinguir entre:

- variables de entorno faltantes;
- tabla `members` inexistente / schema sin ejecutar;
- key de servidor incorrecta;
- conexión correcta.

Si devuelve `PGRST205`, ejecutá `supabase/schema.sql` completo en **Supabase → SQL Editor**, esperá unos segundos y luego ejecutá `supabase/seed.sql`.

## Exportación final
Cuando los 9 integrantes finalizan, Resultados separa ATP y WTA. Cada tour se puede descargar como PDF multipágina, PNG de alta resolución o CSV compatible con Excel. Para esto el proyecto usa `html2canvas` y `jspdf`; al actualizar una instalación existente ejecutá `npm install` para instalar esas dependencias nuevas.

## Fotos locales de los 200 jugadores

Las imágenes de los 200 jugadores ya están descargadas dentro de:

```text
public/assets/players/
```

`lib/player-images.generated.ts` contiene el mapa estático que usa el frontend. Tanto `npm run dev` como `npm run build` utilizan directamente estos archivos locales y no descargan imágenes ni consultan servicios externos.

`public/assets/players/manifest.json` conserva la fuente y la ruta utilizada para cada jugador.
