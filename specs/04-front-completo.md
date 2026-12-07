# SPEC 04 — Front completo: sesión, catálogo de productos y formularios

> **Estado:** Implementado
> **Depende de:** SPEC 00, SPEC 02, SPEC 03
> **Fecha:** 2026-12-07
> **Objetivo:** Construir en `web/` todas las pantallas del catálogo (login, logout, listado, detalle, crear, editar y eliminar con selects dependientes), responsive y mobile-first, con un estilo corporativo propio (HU-02, HU-03 y HU-04 en el Front, y HU-E3).

## Por qué existe esta spec

La SPEC 00 repartía el Front en dos specs: la 04 (sesión y consulta) y la 05 (formulario y borrado). Se juntan en
una sola porque la API ya está completa (SPEC 02 y 03), el Front es todavía el andamiaje de `create-next-app` y
quedan pocas horas para la entrega. La hoja de ruta de la SPEC 00 se actualiza en el paso 1: esta es la 04 y la
de extras pasa a ser la 05.

Las decisiones de seguridad ya están cerradas en la SPEC 00 y se respetan aquí: el Front no conoce
`JWT_SECRET` ni manda `X-Jwt-Secret` (decisión 1), el token va en `Authorization: Bearer` (6), se borra con
`DELETE` desde un botón con confirmación (7), la auditoría se muestra en solo lectura y no se envía (8), el UPC
duplicado se detecta con el `409` de la API (9) y la sesión vive en `localStorage` (14). Esta spec decide la
experiencia: pantallas, estados, diseño visual y cómo se piden los datos.

## Alcance

**Dentro:**

- `/login` y logout (HU-03 #4 y #6).
- Validación de la sesión con `GET /auth/me` al entrar a una pantalla protegida, y cierre de sesión ante cualquier
  `401`.
- `/products`: listado con las seis columnas del PDF, tabla desde `md` y tarjetas en el móvil, y filtro de texto en
  memoria por UPC o descripción (HU-02 #1, HU-04 #1).
- `/products/[id]`: detalle con toda la información (HU-02 #2, HU-04 #2).
- `/products/new` y `/products/[id]/edit`: un formulario compartido con validación en el Front, selects de
  categoría y subcategoría dependientes (HU-02 #4 y #6, HU-E3), el `409` bajo el campo UPC (HU-02 #5) y la
  auditoría en solo lectura.
- Eliminar con un `<dialog>` de confirmación, desde cada fila del listado y desde el detalle (HU-02 #8).
- Mensaje de confirmación en el listado después de crear, editar o eliminar (HU-02 #7).
- Estados de carga, vacío, error (con el `requestId` de la SPEC 03) y `404` en cada pantalla (HU-02 #3).
- Acciones de crear, editar y eliminar ocultas para el manager, y aviso si entra por URL a crear o editar
  (HU-04 #3).
- Sistema visual: paleta azul institucional, IBM Plex Sans y Plex Mono, tema claro, sin gradientes.
- `@tanstack/react-query` para pedir y mutar datos.
- `web/.env` versionado con `NEXT_PUBLIC_API_URL`.
- `README.md`: sección "Front" y las desviaciones del Front en "Supuestos y decisiones".
- Actualizar la hoja de ruta de la SPEC 00 y las referencias a las SPEC 04, 05 y 06 en las SPEC 01, 02 y 03.

**Fuera (para specs futuras):**

- Pruebas automatizadas del Front (Playwright). Quedan para una spec futura.
- Aviso previo de UPC duplicado consultando el listado (HU-02 #5 literal). Ver decisiones.
- Paginación, ordenamiento por columna y filtro por categoría en el listado.
- Tema oscuro.
- Cookie `httpOnly` para el token (la decisión 14 de la SPEC 00 mantiene `localStorage`).
- Cambios en la API. Si falta algo, se anota como riesgo y se resuelve en otra spec.
- `/health` y los demás extras (SPEC 05, antes 06).

## Modelo de datos

No hay tablas, migraciones ni endpoints nuevos. El Front consume los contratos de las SPEC 02 y 03.

### Tipos del Front (`web/src/lib/types.ts`)

```ts
type Role = 'admin' | 'manager';
interface SessionUser { id: number; email: string; role: Role }
interface Session { accessToken: string; user: SessionUser }   // lo que se guarda en localStorage

interface Product {
  id: number; upcCode: string; upcDescription: string | null;
  categoryCode: string; subCategoryCode: string;
  dateAdded: string; updatedDate: string; addedBy: string; modifiedBy: string;
}
interface ProductInput { upcCode: string; upcDescription: string; categoryCode: string; subCategoryCode: string }
interface Category { code: string; name: string | null }
interface Subcategory { code: string; categoryCode: string; name: string | null }
```

### Sesión en `localStorage`

- Clave: `catalogo-upc.session`. Valor: `Session` en JSON, tal como lo devuelve `POST /auth/login`.
- Solo se lee en el navegador (en un efecto o en una función que llama el cliente), nunca durante el render del
  servidor.
- El `user` guardado sirve para pintar el encabezado mientras responde `/auth/me`. El rol que decide qué acciones
  se ven sale de `GET /auth/me`.

### Cliente de la API (`web/src/lib/api.ts`)

- `apiFetch<T>(path, options)`: antepone `NEXT_PUBLIC_API_URL`, agrega `Authorization: Bearer <token>` si hay
  sesión y `Content-Type: application/json` si hay body. Un `204` devuelve `undefined`.
- Toda respuesta que no es `2xx` lanza `ApiError { status, messages: string[], requestId?: string }`, leído del
  formato común de errores de la SPEC 03 (`message` puede ser `string` o `string[]`).
- Un `401` en cualquier ruta que no sea `POST /auth/login` borra la sesión y navega a `/login?sesion=vencida`.
- Si la API no responde (error de red), lanza `ApiError` con `status: 0` y el mensaje
  `No se pudo conectar con la API en <url>. Verifica que esté levantada.`

### Claves de TanStack Query

| Clave | Petición |
|---|---|
| `['me']` | `GET /auth/me` |
| `['products']` | `GET /products` |
| `['products', id]` | `GET /products/:id` |
| `['categories']` | `GET /categories` |
| `['subcategories', categoryCode]` | `GET /categories/:categoryCode/subcategories` |

- `QueryClient` con `retry: false` y `staleTime: 30_000`. Un `4xx` no se reintenta, y un error de red muestra el
  botón "Reintentar".
- Crear, editar y eliminar son `useMutation` que, al terminar bien, invalidan `['products']` (y
  `['products', id]` en editar y eliminar).
- El logout llama `queryClient.clear()` para que la siguiente sesión no vea datos de la anterior.

### Rutas

| Ruta | Acceso | Contenido |
|---|---|---|
| `/` | — | Redirige a `/products` |
| `/login` | público | Formulario de login. Con sesión guardada, redirige a `/products` |
| `/products` | admin, manager | Listado, filtro y aviso de confirmación |
| `/products/new` | admin | Formulario de alta. El manager ve "No tienes permiso…" |
| `/products/[id]` | admin, manager | Detalle |
| `/products/[id]/edit` | admin | Formulario de edición. El manager ve "No tienes permiso…" |

Las rutas protegidas viven en el grupo `src/app/(app)/`, cuyo `layout.tsx` monta `AuthGate`: sin sesión en
`localStorage` redirige a `/login`; con sesión, llama `/auth/me` y entrega el usuario por contexto (`useAuth()`).
Mientras responde, muestra el esqueleto del encabezado. No se usa `proxy`/`middleware` de Next: el token vive en
`localStorage` y el servidor no lo ve.

### Aviso de confirmación

Después de crear, editar o eliminar, el Front navega a `/products?aviso=creado|editado|eliminado`. El listado
muestra el texto en un banner con `role="status"` ("Producto creado.", "Cambios guardados.", "Producto
eliminado.") y limpia el parámetro con `router.replace('/products')`, para que recargar no lo repita.

### Validación del formulario en el Front

Se valida al enviar y, después del primer envío, al salir de cada campo. Mismas reglas que la API (SPEC 03):

| Campo | Regla | Mensaje |
|---|---|---|
| UPC | Obligatorio | `Ingresa el código UPC.` |
| UPC | Exactamente 12 dígitos, después de `trim` | `El UPC debe tener exactamente 12 dígitos.` |
| Descripción | Hasta 500 caracteres | `La descripción admite hasta 500 caracteres.` |
| Categoría | Obligatoria | `Elige una categoría.` |
| Subcategoría | Obligatoria | `Elige una subcategoría.` |

- Los errores van bajo cada campo, enlazados con `aria-describedby`, con `aria-invalid` en el control. Al enviar
  con errores, el foco va al primer campo inválido.
- Respuestas de la API: `409` → el `message` bajo el campo UPC. `400` → los `messages` en una alerta arriba del
  formulario. `404` → estado "Este producto ya no existe". `403` → alerta "No tienes permiso…". `5xx` y red →
  alerta con el mensaje y el `requestId` como "Código de soporte".
- El campo UPC usa `inputMode="numeric"`, `autoComplete="off"` y `maxLength={12}`. No se descartan caracteres al
  escribir: la validación los marca, así lo que se ve es lo que se envía.

### Selects dependientes (HU-E3)

- Categoría: `<select>` con `GET /categories`, ordenadas por `code` como las devuelve la API. Opción inicial
  vacía: "Elige una categoría".
- Subcategoría: deshabilitada hasta que haya categoría, con el texto "Primero elige una categoría". Al cambiar la
  categoría se limpia la subcategoría elegida y se pide `['subcategories', code]`. Mientras carga dice
  "Cargando subcategorías…".
- Como el CSV no trae nombres, la opción muestra `name` si existe y si no, el `code`.
- En la edición, los dos selects arrancan con los códigos del producto.

### Fechas

`formatDate(iso)` en `web/src/lib/format.ts` usa
`Intl.DateTimeFormat('es-SV', { timeZone: 'America/El_Salvador', dateStyle: 'short', timeStyle: 'short' })`.
Se pinta dentro de `<time dateTime={iso} title={iso}>`: se lee la hora local de El Salvador y el valor UTC
exacto queda disponible al pasar el mouse.

## Diseño visual

Se implementa siguiendo la skill `frontend-design`. Contexto: una herramienta interna de gobierno para
mantener un catálogo de productos. La usan un administrador (cargar y corregir) y un manager (consultar). El
trabajo principal de la interfaz es **encontrar un producto por su UPC o su descripción y confiar en lo que se
ve**. Tema claro, sin gradientes, sin sombras decorativas: la estructura se marca con bordes y con espacio.

### Paleta (tokens en `globals.css`, bloque `@theme`)

| Token | Hex | Uso |
|---|---|---|
| `brand` | `#12355B` | Barra superior, títulos de página |
| `action` | `#1D5FA8` | Botón primario, enlaces, anillo de foco |
| `action-hover` | `#174D88` | Hover y activo del botón primario |
| `canvas` | `#F4F6F9` | Fondo de la página |
| `surface` | `#FFFFFF` | Tabla, tarjetas, formularios, diálogo |
| `ink` | `#1B2430` | Texto principal |
| `ink-muted` | `#566273` | Texto secundario (fechas, "Sin descripción", ayudas) |
| `line` | `#D5DCE4` | Bordes y separadores |
| `danger` | `#B42318` | Eliminar y errores |
| `success` | `#1E7A46` | Banner de confirmación |

Todas las combinaciones de texto cumplen contraste AA (4.5:1) sobre `surface` y `canvas`. El estado no se comunica
solo con color: los errores llevan texto y los banners un icono.

### Tipografía

- **IBM Plex Sans** (400, 500 y 600) para toda la interfaz, con `next/font/google`.
- **IBM Plex Mono** (400 y 500) solo para los códigos UPC: los 12 dígitos quedan alineados en la tabla y se
  comparan a simple vista. Los códigos de categoría y subcategoría van en Plex Sans con `tabular-nums`.
- Escala: 14 px (ayudas y metadatos), 16 px (cuerpo y controles), 20 px (títulos de sección), 24 px (título de
  página en el móvil), 30 px (título de página desde `md`). Interlineado 1.5 en el cuerpo y 1.2 en los títulos.
- Sin mayúsculas sostenidas en etiquetas, sin textos sobre los títulos y sin cadenas unidas con puntos medios.
  Frases en minúscula inicial ("Nuevo producto", no "NUEVO PRODUCTO").

### Elemento distintivo

Lo único que se permite llamar la atención es el **UPC en el detalle**: es el título de la página, en Plex Mono a
28–32 px con un leve espaciado entre dígitos, y la descripción debajo como subtítulo. Todo lo demás es tranquilo:
el UPC es la identidad del producto en este dominio, y así se lee primero.

### Forma y espacio

- Radios con jerarquía: 4 px en etiquetas de categoría, 6 px en botones y campos, 8 px en paneles (tabla,
  formulario, diálogo).
- Contenedor `max-w-6xl`, con margen lateral de 16 px en el móvil, 24 px en `md` y 32 px en `lg`.
- Objetivos táctiles de 44 px de alto como mínimo en el móvil.
- Movimiento: solo en respuesta a una acción (abrir el diálogo, aparecer el banner), con `transition` corta y
  desactivado con `prefers-reduced-motion`. Nada se anima al cargar.

### Maquetas

```
Móvil (<768 px): listado                      Desde md: listado
┌──────────────────────────────┐              ┌──────────────────────────────────────────────────────────┐
│ Catálogo UPC            [≡]  │ barra brand  │ Catálogo UPC            admin@prueba.local  Admin  Salir │
├──────────────────────────────┤              ├──────────────────────────────────────────────────────────┤
│ Productos                    │              │ Productos                              [Nuevo producto]  │
│ 112 productos                │              │ 112 productos                                            │
│ [Nuevo producto]  (ancho)    │              │ [ Buscar por UPC o descripción……… ]                      │
│ [ Buscar por UPC o descr… ]  │              │ ┌──────────────────────────────────────────────────────┐ │
│ ┌──────────────────────────┐ │              │ │Descripción   UPC          Cat  Subcat  Alta  Modif ⋯ │ │
│ │Bebida Energizante 473ml  │ │              │ │Bebida Ene…   795106933306 BEB  BEB-ENE 26/11 30/11 ⋯│ │
│ │795106933306              │ │              │ │…                                                     │ │
│ │[BEB] [BEB-ENE]           │ │              │ └──────────────────────────────────────────────────────┘ │
│ │Alta 26/11/25 11:03       │ │              │                                                          │
│ │Modificado 30/11/25 11:03 │ │              └──────────────────────────────────────────────────────────┘
│ │[Ver] [Editar] [Eliminar] │ │
│ └──────────────────────────┘ │              Detalle (todas las anchuras, apilado en el móvil)
└──────────────────────────────┘              ┌─────────────────────────────────────────┐
                                              │ ← Productos                             │
                                              │ 795106933306         (Plex Mono, grande)│
                                              │ Bebida Energizante Sin Azúcar 473ml     │
                                              │ [Editar] [Eliminar]                     │
                                              │ ┌ Clasificación ─┐ ┌ Registro ────────┐ │
                                              │ │Categoría BEB   │ │Alta: fecha, quién│ │
                                              │ │Subcat. BEB-ENE │ │Modif: fecha,quién│ │
                                              │ └────────────────┘ └──────────────────┘ │
                                              └─────────────────────────────────────────┘
```

- Contenido alineado a la izquierda en todas las pantallas. El login es la única pantalla centrada: un panel de
  400 px de ancho máximo sobre `canvas`, con el nombre "Catálogo UPC" en `brand` arriba del formulario.
- En el móvil, la barra superior muestra el nombre y un botón de menú que despliega el email, el rol y "Cerrar
  sesión". Desde `md`, los tres van a la vista en la barra.
- En la tabla, la columna de acciones lleva "Ver" siempre y, solo para admin, "Editar" y "Eliminar" como botones
  de texto con nombre accesible que incluye el UPC (`aria-label="Eliminar 795106933306"`).
- El formulario es de una columna en el móvil y de dos desde `md` (UPC y descripción arriba, categoría y
  subcategoría abajo), con los botones "Cancelar" y "Guardar producto" / "Guardar cambios" al final.
- El diálogo de borrado: título "¿Eliminar este producto?", texto "Se eliminará «descripción» (UPC
  795106933306). Esta acción no se puede deshacer.", botones "Cancelar" (foco inicial) y "Eliminar producto" en
  `danger`. Mientras se borra, el botón dice "Eliminando…" y está deshabilitado.

### Textos de los estados

| Estado | Texto |
|---|---|
| Login con credenciales malas | `Usuario o contraseña incorrectos.` (el `message` de la API) |
| Login con `429` | El `message` de la API |
| Sesión vencida (`/login?sesion=vencida`) | `Tu sesión venció. Inicia sesión de nuevo.` |
| Listado cargando | Esqueleto de 6 filas con la forma de la tabla o de las tarjetas |
| Catálogo vacío | `El catálogo no tiene productos.` y, para admin, el botón "Nuevo producto" |
| Filtro sin resultados | `Ningún producto coincide con «texto».` y el botón "Limpiar búsqueda" |
| Error al cargar | El mensaje del `ApiError`, `Código de soporte: <requestId>` si lo hay, y "Reintentar" |
| Producto inexistente | `No existe un producto con el id 999.` (el `message` del 404) y el enlace "Volver a productos" |
| Manager en crear o editar | `No tienes permiso para crear ni editar productos.` y el enlace "Volver a productos" |
| Descripción vacía | `Sin descripción`, en `ink-muted` |
| Auditoría en el alta | `La fecha y el usuario se registran al guardar.` |
| Auditoría en la edición | `Alta: <fecha> por <addedBy>` y `Última modificación: <fecha> por <modifiedBy>`, en solo lectura |

### Calidad mínima

- HTML semántico: `<header>`, `<main>`, `<table>` con `<th scope="col">`, `<label>` en cada campo y `<dialog>`
  nativo para el borrado.
- Foco visible en todos los controles (`focus-visible`, anillo de 2 px en `action`).
- El filtro tiene `<label>` visible ("Buscar") y el conteo "N de M productos" vive en una región `aria-live`.
- Sin `dangerouslySetInnerHTML` en ninguna parte.

### Archivos

| Archivo en `web/` | Contenido |
|---|---|
| `.env` | `NEXT_PUBLIC_API_URL=http://localhost:3000` (versionado) |
| `src/app/globals.css` | Tailwind, tokens de la paleta y de las fuentes en `@theme` |
| `src/app/layout.tsx` | `lang="es"`, fuentes, metadatos ("Catálogo UPC") y `Providers` |
| `src/app/providers.tsx` | `QueryClientProvider` (cliente) |
| `src/app/page.tsx` | Redirige a `/products` |
| `src/app/login/page.tsx` | Pantalla de login |
| `src/app/(app)/layout.tsx` | `AuthGate` y `AppHeader` alrededor de las rutas protegidas |
| `src/app/(app)/products/page.tsx` | Listado |
| `src/app/(app)/products/new/page.tsx` | Alta |
| `src/app/(app)/products/[id]/page.tsx` | Detalle |
| `src/app/(app)/products/[id]/edit/page.tsx` | Edición |
| `src/lib/types.ts` | Tipos de la sección "Tipos del Front" |
| `src/lib/session.ts` | `getSession`, `saveSession`, `clearSession` |
| `src/lib/api.ts` | `apiFetch` y `ApiError` |
| `src/lib/queries.ts` | Funciones y hooks de TanStack Query (`useProducts`, `useProduct`, `useCategories`, `useSubcategories`, `useCreateProduct`, `useUpdateProduct`, `useDeleteProduct`) |
| `src/lib/format.ts` | `formatDate` |
| `src/components/auth-gate.tsx` | `AuthGate`, `AuthContext` y `useAuth()` |
| `src/components/app-header.tsx` | Barra superior con usuario, rol y "Cerrar sesión" |
| `src/components/product-list.tsx` | Tabla (`md` en adelante) y tarjetas (móvil) |
| `src/components/product-form.tsx` | Formulario compartido de alta y edición, con los selects dependientes |
| `src/components/delete-product-dialog.tsx` | `<dialog>` de confirmación y la mutación de borrado |
| `src/components/ui.tsx` | Piezas mínimas reutilizadas: `Button`, `Alert`, `Field`, `Badge`, `UpcCode`, `DateTime` |

Se borran los SVG del andamiaje en `public/` y el `README.md` de `create-next-app` en `web/` pasa a ser una
línea que remite al `README.md` de la raíz.

## Plan de implementación

Todos los comandos se ejecutan en `web/`, salvo que se indique otra cosa. Antes de escribir código de Next, leer
`web/AGENTS.md` y la guía relevante en `node_modules/next/dist/docs/` (Next 16 cambia APIs respecto de versiones
anteriores). Un commit por paso.

1. **Hoja de ruta.** En la SPEC 00, la tabla "Hoja de ruta de specs" queda con `04-front-completo` (HU-02, HU-03 y
   HU-04 en el Front, y HU-E3; depende de 02 y 03) y `05-extras-pruebas-y-salud` (antes 06). Se ajustan los
   hitos. En las SPEC 01, 02 y 03, "SPEC 04 y 05" pasa a "SPEC 04" y "SPEC 06" pasa a "SPEC 05". Prueba:
   `grep -rn "SPEC 06" specs` no devuelve nada.
2. **Base.** Instalar `@tanstack/react-query`. Crear `web/.env`. En `globals.css`, los tokens de la paleta y de las
   fuentes, sin el bloque de tema oscuro. `layout.tsx` con IBM Plex Sans y Plex Mono, `lang="es"` y el título
   "Catálogo UPC". `providers.tsx` con el `QueryClient`. `page.tsx` redirige a `/products`. Borrar los SVG del
   andamiaje. Prueba: `npm run build` pasa y `/` redirige a `/products` (que todavía da 404).
3. **Cliente de la API.** `types.ts`, `session.ts`, `api.ts` y `format.ts`. Prueba: `npm run build` compila.
4. **Login.** `/login` con email y contraseña, "Iniciar sesión" (deshabilitado y con el texto "Iniciando
   sesión…" mientras espera), los errores del `401` y del `429`, el aviso de sesión vencida, y la redirección a
   `/products` si ya hay sesión. Al entrar, `saveSession` y navegar a `/products`. Prueba: con la API arriba, el
   admin entra y `localStorage` tiene `catalogo-upc.session`. Una clave mala muestra el mensaje de la API.
5. **Rutas protegidas.** `(app)/layout.tsx` con `AuthGate` (`/auth/me`) y `AppHeader` (email, rol como
   "Administrador" o "Consulta", y "Cerrar sesión", con el menú del móvil). `products/page.tsx` como página
   vacía con su título. Prueba: sin sesión, `/products` lleva a `/login`. Con sesión, se ve el encabezado.
   "Cerrar sesión" borra `localStorage` y vuelve a `/login`. Un token alterado en `localStorage` termina en
   `/login?sesion=vencida`.
6. **Listado.** `useProducts` y `product-list.tsx`: tabla desde `md` y tarjetas en el móvil, con las seis columnas
   del PDF, el UPC en `UpcCode` y las fechas en `DateTime`. Estados de carga, vacío y error. "Ver" en cada fila.
   Prueba: el listado muestra tantos productos como `GET /products`, y el UPC `010433218194` conserva el cero.
7. **Filtro.** Caja "Buscar" que filtra en memoria por UPC o descripción (sin distinguir mayúsculas ni tildes) y el
   conteo "N de M productos". Estado "Ningún producto coincide…" con "Limpiar búsqueda". Prueba: escribir `7951`
   deja solo los productos cuyo UPC contiene esos dígitos.
8. **Detalle.** `products/[id]/page.tsx` con `useProduct`: UPC como título, descripción, clasificación y registro.
   Estados de carga, error y `404`. "Editar" y "Eliminar" solo para admin. Prueba: `/products/999999` muestra
   `No existe un producto con el id 999999.` Como manager, no hay botones.
9. **Eliminar.** `delete-product-dialog.tsx` con `<dialog>` y `useDeleteProduct`, abierto desde el detalle y desde
   cada fila del listado (solo admin). Al terminar, navega a `/products?aviso=eliminado` y el listado muestra y
   limpia el banner. Prueba: eliminar un producto lo quita del listado y muestra "Producto eliminado.". Esc y
   "Cancelar" cierran sin borrar.
10. **Formulario de alta.** `product-form.tsx` con los cuatro campos, la validación del Front, el select de
    categoría y el de subcategoría todavía sin dependencia (lista vacía hasta elegir categoría). Mapeo de errores
    de la API (`409` al campo UPC, `400` a la alerta). `products/new/page.tsx` con `useCreateProduct`, "Nuevo
    producto" en el listado (solo admin) y el aviso para el manager. Al guardar, navega a
    `/products?aviso=creado`. Prueba: guardar vacío marca los tres campos obligatorios y no hace ninguna
    petición. Un UPC existente muestra el `409` bajo el campo.
11. **Selects dependientes (HU-E3).** `useSubcategories(categoryCode)`: al cambiar la categoría se limpia la
    subcategoría y se recargan sus opciones. Prueba: elegir `BEB` y luego `LAC` deja la subcategoría vacía y solo
    muestra subcategorías `LAC-…`.
12. **Edición.** `products/[id]/edit/page.tsx` con `useProduct` y `useUpdateProduct`: el formulario arranca con los
    datos del producto, la auditoría se ve en solo lectura y "Guardar cambios" hace el `PUT`. `404` si el producto
    no existe, aviso para el manager y navegación a `/products?aviso=editado`. Prueba: cambiar la descripción la
    actualiza en el listado, con la nueva fecha de modificación y `modifiedBy` del admin.
13. **README.** Sección "Front": cómo levantarlo, `web/.env`, las rutas y qué ve cada rol. En "Supuestos y
    decisiones", una sección "Front (HU-02, HU-03, HU-04)" con el qué, el riesgo y la alternativa de: token en
    `localStorage` (decisión 14), sin aviso previo de UPC duplicado (solo `409`), auditoría solo en lectura y no
    enviada, rol tomado de `/auth/me`, fechas mostradas en hora de El Salvador con el UTC en el `title`, listado
    filtrado solo en memoria y sin pruebas automatizadas del Front. `web/README.md` pasa a remitir al de la raíz.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` pasan en `web/` sin errores.
- [x] `web/.env` está versionado con `NEXT_PUBLIC_API_URL` y no contiene `JWT_SECRET`.
- [x] Ninguna petición del Front lleva el header `X-Jwt-Secret` ni un campo `token` en el body (pestaña Red del
      navegador).
- [x] Sin sesión, abrir `/products`, `/products/1`, `/products/new` o `/products/1/edit` lleva a `/login`.
- [x] Con `admin@prueba.local` / `Admin123!`, el login guarda `catalogo-upc.session` en `localStorage` y lleva a
      `/products`.
- [x] Una contraseña incorrecta muestra `Usuario o contraseña incorrectos.` y no guarda nada.
- [x] Recargar `/products` con sesión mantiene al usuario dentro.
- [x] "Cerrar sesión" borra `catalogo-upc.session` y vuelve a `/login`. Volver atrás en el navegador no muestra
      datos.
- [x] Reemplazar el token guardado por un valor inválido y recargar lleva a `/login?sesion=vencida`, con el aviso
      de sesión vencida.
- [x] El listado muestra descripción, UPC, categoría, subcategoría, fecha de alta y fecha de modificación de todos
      los productos que devuelve `GET /products`.
- [x] El UPC `010433218194` se ve con el cero a la izquierda, en Plex Mono.
- [x] Las fechas se ven en hora de El Salvador (UTC−6), y el atributo `dateTime` de `<time>` tiene el valor UTC de
      la API.
- [x] A 360 px de ancho, el listado se ve como tarjetas sin scroll horizontal. Desde 768 px se ve como tabla.
- [x] Escribir en "Buscar" filtra por UPC o descripción y actualiza "N de M productos". Un texto sin resultados
      muestra "Limpiar búsqueda".
- [x] `/products/:id` muestra todos los campos del producto, con el UPC como título.
- [x] `/products/999999` muestra `No existe un producto con el id 999999.`
- [x] Como manager, ni el listado ni el detalle muestran "Nuevo producto", "Editar" ni "Eliminar".
- [x] Como manager, abrir `/products/new` o `/products/1/edit` muestra `No tienes permiso para crear ni editar
      productos.`
- [x] Guardar el formulario vacío marca UPC, categoría y subcategoría como obligatorios, lleva el foco al UPC y no
      hace ninguna petición a la API.
- [x] Un UPC de 11 dígitos o con letras muestra `El UPC debe tener exactamente 12 dígitos.` sin llamar a la API.
- [x] Un UPC ya registrado muestra `Ya existe un producto con el UPC …` bajo el campo UPC (`409` de la API).
- [x] La subcategoría está deshabilitada sin categoría. Cambiar la categoría limpia la subcategoría elegida y
      muestra solo subcategorías de la nueva categoría.
- [x] Crear un producto lleva a `/products` con "Producto creado." y el producto aparece en el listado.
- [x] Editar un producto lleva a `/products` con "Cambios guardados." y el listado muestra la nueva fecha de
      modificación. Recargar la página ya no muestra el aviso.
- [x] El formulario de edición muestra la auditoría en solo lectura y el body del `PUT` solo tiene `upcCode`,
      `upcDescription`, `categoryCode` y `subCategoryCode`.
- [x] "Eliminar" abre un diálogo que nombra el producto y su UPC. "Cancelar" y Esc lo cierran sin borrar.
      "Eliminar producto" lo borra con `DELETE /products/:id`, y el listado muestra "Producto eliminado." sin ese
      producto.
- [x] Con la API apagada, el listado muestra `No se pudo conectar con la API en http://localhost:3000. Verifica que
      esté levantada.` y el botón "Reintentar".
- [x] Todos los controles se pueden usar solo con el teclado y tienen el foco visible.
- [x] Ningún estilo usa gradientes (`grep -rn "gradient" web/src` no devuelve nada).
- [x] El `README.md` tiene la sección "Front" y las desviaciones del paso 13 en "Supuestos y decisiones".
- [x] La SPEC 00 lista `04-front-completo` y `05-extras-pruebas-y-salud` en la hoja de ruta, y `grep -rn "SPEC 06"
      specs` no devuelve nada.

## Decisiones tomadas y descartadas

- **Sí:** una sola spec para todo el Front, con login y logout. La API está completa y el Front no se puede usar
  sin sesión. La hoja de ruta de la SPEC 00 se actualiza en el paso 1.
- **No:** mantener la 04 (sesión y consulta) y la 05 (formulario) por separado. Duplica la ceremonia de spec y
  rama con poco tiempo.
- **Sí:** paleta azul institucional (`#12355B` de marca, `#1D5FA8` de acción) sobre gris frío, tema claro y sin
  gradientes. Es lo que se espera de un sistema interno de gobierno, y el pedido excluye gradientes.
- **No:** verde petróleo ni grafito con azul. Se consideraron y se eligió la azul.
- **Sí:** IBM Plex Sans para la interfaz y Plex Mono solo para los UPC. Los dígitos alineados ayudan a comparar
  códigos, que es la tarea principal.
- **No:** Public Sans ni Source Sans 3. Se consideraron y se eligió Plex.
- **Sí:** el UPC grande en Plex Mono como título del detalle es el único elemento llamativo. El resto se mantiene
  sobrio, como pide la skill `frontend-design`.
- **Sí:** solo el `409` de la API para el UPC duplicado, mostrado bajo el campo (decisión 9 de la SPEC 00).
- **No:** descargar el listado y revisar el UPC antes de enviar, como pide HU-02 #5. No escala, tiene condición de
  carrera y duplica la regla. Se documenta en el README.
- **Sí:** tarjetas en el móvil y tabla desde `md`. Mobile-first: en 360 px las seis columnas no caben sin scroll
  horizontal.
- **No:** una sola tabla con scroll horizontal. En el móvil esconde las fechas.
- **Sí:** filtro de texto en memoria por UPC o descripción. Son unos 110 productos ya descargados, y la API no
  filtra (SPEC 03).
- **No:** filtro por categoría ni búsqueda en la API. No los pide el PDF.
- **Sí:** `<dialog>` nativo para confirmar el borrado, desde cada fila y desde el detalle. Atrapa el foco y cierra
  con Esc sin librerías, y nombra el producto que se va a borrar.
- **No:** `window.confirm()`. No se puede estilizar ni nombrar bien la acción.
- **Sí:** TanStack Query para pedir y mutar datos. Da caché, estados de carga y error, e invalidación del listado
  después de crear, editar o eliminar sin código repetido. Decisión del candidato.
- **No:** `fetch` con hooks propios. Era la recomendación de la IA (cero dependencias). Se descartó a favor de
  TanStack Query.
- **Sí:** todas las páginas protegidas son componentes de cliente. El token vive en `localStorage` (decisión 14) y
  el servidor de Next no lo ve.
- **No:** `proxy`/`middleware` de Next para proteger rutas. Necesitaría el token en una cookie.
- **Sí:** `GET /auth/me` al entrar, y el rol que decide los botones sale de ahí. Un rol editado a mano en
  `localStorage` no muestra botones de admin (y la API igual respondería `403`).
- **Sí:** cualquier `401` fuera del login cierra la sesión y lleva a `/login?sesion=vencida`. Cubre el token
  vencido a las 8 h (decisión 4).
- **Sí:** fechas en hora de El Salvador con `Intl.DateTimeFormat`, y el UTC exacto en `dateTime` y `title`. Todos
  ven la misma hora sin importar la zona de su equipo, y la API sigue en UTC como pide el DoD.
- **No:** la zona del navegador, ni el ISO UTC tal cual en la tabla.
- **Sí:** `web/.env` versionado con `NEXT_PUBLIC_API_URL`. Next solo lee los `.env` de `web/`, y el evaluador no
  configura nada. Es una URL pública, no un secreto.
- **Sí:** confirmación con `?aviso=` en la URL, limpiada con `router.replace`. Sin contexto global de toasts, y
  recargar no repite el aviso.
- **Sí:** validación en el Front con las mismas reglas que la API, y la API sigue siendo la autoridad. Cumple
  HU-02 #4 ("validado en el Front y en la API").
- **Sí:** sin pruebas automatizadas del Front en esta spec. Playwright queda para una spec futura, a pedido del
  candidato. Esta spec se verifica con los criterios de aceptación a mano.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Next 16 cambia APIs (params como `Promise`, `middleware` → `proxy`, etc.) respecto de lo que conoce la IA | Leer `web/AGENTS.md` y la guía de `node_modules/next/dist/docs/` antes de cada paso. En las páginas de cliente, `useParams()` en lugar de `params` |
| Leer `localStorage` durante el render provoca errores de hidratación | `getSession()` solo se llama en efectos o eventos. El primer render del servidor y del cliente muestra el esqueleto |
| `next/font/google` necesita red en `npm run build` y `npm run dev` | Pila de respaldo `ui-sans-serif, system-ui` y `ui-monospace` en los tokens. Se anota en el README |
| El evaluador prueba el contrato literal del PDF desde el Front (`X-Jwt-Secret`, `token` en el body, aviso previo del UPC) | Cada desviación está en "Supuestos y decisiones", y la API responde con un mensaje explicativo a los casos literales |
| Un XSS leería el token de `localStorage` | React escapa el contenido, no hay `dangerouslySetInnerHTML`, y el token expira a las 8 h. La cookie `httpOnly` queda documentada como mejora |
| Sin pruebas automatizadas, una regresión del Front pasa desapercibida | `npm run build` y `npm run lint` en cada paso, y el checklist de criterios de aceptación antes de integrar a `main` |
| El `<dialog>` se comporta distinto entre navegadores | Se abre con `showModal()`, que soportan los navegadores actuales, y se prueba Esc y el foco en Chrome y Safari |

## Lo que **no** está en esta spec

- Pruebas automatizadas del Front (Playwright).
- Aviso previo de UPC duplicado consultando el listado.
- Paginación, ordenamiento por columna y filtro por categoría.
- Tema oscuro.
- Cookie `httpOnly` para el token.
- Cambios en la API.
- `/health` y demás extras (SPEC 05).

Cada una de esas cosas, si llega, va en su propia spec.
