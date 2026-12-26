# Trazabilidad, observaciones y videos del deportista

## Qué hace

En el perfil de cada deportista (**Deportistas → clic en el nombre**) ahora hay:

- **Perfil de habilidades y Evolución**: gráficas hechas con las evaluaciones reales. Antes mostraban datos de ejemplo.
- **Observaciones del entrenador**: notas deportivas con fecha, tipo y autor. Son internas, salvo que se decida compartirlas.
- **Trazabilidad de posiciones**: los cambios de posición de juego, por ejemplo de mediocampista a defensa.
- **Galería de videos**: los videos quedan guardados en la plataforma y se ven desde cualquier equipo.

El deportista ve las observaciones compartidas en **Portal Futbolista → Comentarios** y la evolución de sus evaluaciones en **Portal Futbolista → Progreso**.

## Cómo se usa

### Escribir una observación

1. Abre el perfil del deportista y pulsa **Nueva observación**.
2. Elige el tipo (Técnica, Táctica, Física, Actitud o General) y la fecha. No se aceptan fechas futuras.
3. Escribe la nota, de máximo 1000 caracteres. No incluyas información médica ni psicológica.
4. Decide si la compartes:
   - **Apagado (así viene siempre)**: solo la ven los administradores y los entrenadores a cargo.
   - **Encendido**: la ven también el deportista y su familia, con el nombre de quien la escribió. Les llega un aviso dentro de la plataforma, una sola vez aunque después se edite.
5. Pulsa **Guardar**.

Para corregirla o borrarla usa el lápiz o la caneca. Si apagas «Compartir», el deportista deja de verla, pero el aviso que ya recibió no se borra (el aviso no contiene el texto).

### Ver y cambiar la posición

En **Trazabilidad de posiciones**, «Hoy» es la posición actual. Debajo está cada cambio, con la fecha y quién lo hizo; lo más reciente aparece primero. «Posición inicial» es la que se asignó al confirmar la inscripción.

Para cambiarla:

1. Pulsa **Cambiar posición**.
2. Elige la nueva: Portero, Defensa, Mediocampista o Delantero.
3. Pulsa **Guardar**. El cambio aparece enseguida en la lista.

Solo se puede cambiar la de un deportista confirmado.

### Leer las gráficas

- **Perfil de habilidades** (0 a 100): Técnica y Táctica son el promedio de sus calificaciones de 1 a 10, multiplicado por 10. Fuerza, Velocidad y Resistencia comparan al deportista con los de su categoría. Una raya (—) significa que no se ha evaluado o que todavía no hay con quién compararlo.
- **Evolución**: elige una prueba y verás cada valor registrado. En pruebas de tiempo, como un sprint, un número menor es mejor.

Si no hay evaluaciones, se ven los ejes vacíos.

### Subir un video

Pulsa **Subir videos** y elige uno o varios archivos MP4, MOV, WEBM o MKV, de hasta 500 MB cada uno. Espera a que termine la barra antes de salir. Para verlo, haz clic en la tarjeta.

> **Los videos que se agregaron antes de este cambio hay que subirlos de nuevo.** Nunca llegaron a la plataforma: solo estaban, de forma temporal, en el navegador de quien los eligió. No se pueden recuperar.

Si un video no se reproduce, pulsa **Reintentar**. Si sigue igual, el navegador no puede leer ese formato: conviértelo a MP4 (H.264) y súbelo otra vez.

## Quién puede ver y hacer qué

| | Administrador | Entrenador a cargo | Otro entrenador | Psicólogo | Auxiliar | Deportista |
|---|---|---|---|---|---|---|
| Ver observaciones | Todas | Todas las del deportista | No | No | No | Solo las suyas compartidas |
| Crear observaciones | Sí | Sí | No | No | No | No |
| Editar o eliminar observaciones | Todas | Solo las que escribió | No | No | No | No |
| Ver trazabilidad de posiciones y gráficas | Sí | Sí | No | No | No | Solo su Evolución |
| Cambiar la posición | Sí | Sí | No | No | No | No |
| Ver y subir videos | Sí | Sí | No | No | No | No |
| Eliminar videos | Todos | Solo los que subió | No | No | No | No |

«A cargo» es tener asignada la categoría o el grupo actual del deportista. Si lo cambian de categoría, el entrenador anterior deja de tener acceso.

## Qué se registra y desde cuándo

**En la trazabilidad se ven solo los cambios de posición.** La plataforma también guarda por dentro lo demás, porque la gráfica de Evolución necesita las evaluaciones. Desde el día en que se activó, queda guardado con fecha y con quién lo hizo:

- El registro en la plataforma, y la confirmación o el rechazo de la inscripción.
- Cada cambio de posición.
- Cada cambio de categoría o grupo, también cuando se elimina el grupo en el que estaba.
- Cada calificación o prueba física: valor anterior, valor nuevo y si se eliminó.

Guardar sin cambiar nada no agrega ningún registro.

**Lo anterior a esa fecha:** se cargan la fecha de registro, la de confirmación o rechazo y el último valor de cada evaluación. Los valores intermedios no existen, porque la plataforma los reemplazaba. Tampoco se sabe desde cuándo tiene su posición y categoría actuales: si un deportista ya estaba confirmado, su lista empieza vacía y muestra el primer cambio que se haga.

## Qué no se registra

- Pagos, deudas, datos médicos, documentos, datos del acudiente y resultados psicológicos.
- La nota interna que se escribe al confirmar o rechazar una inscripción.
- Las observaciones, que tienen su propia sección.
- Los cambios de nombre de una categoría o grupo: el pasado conserva el nombre que tenía.

Los cambios ya registrados no se pueden editar ni borrar desde la plataforma. Si se elimina definitivamente la cuenta del deportista, se eliminan con ella.

La posición y la categoría se asignan al confirmar la inscripción. Después, la posición se cambia desde el perfil. Para la categoría no hay pantalla: solo se puede desde el administrador interno (Django), y ese cambio también queda guardado.

---

## Parte técnica

### Endpoints (`/api/v1`)

| Método y ruta | Uso | Roles |
|---|---|---|
| `GET, POST /players/{id}/observations/` | Listar (5 por página) y crear | admin, entrenador a cargo |
| `PATCH, DELETE /players/{id}/observations/{obs}/` | Editar y eliminar | admin, autor a cargo |
| `GET /players/me/observations/` | Observaciones compartidas propias | jugador |
| `PATCH /players/{id}/position/` | Cambiar solo la posición (`{"position": "Defensa"}`, texto de máximo 30 caracteres, igual que al confirmar). Responde 422 si no está confirmado | admin, entrenador a cargo |
| `GET /players/{id}/history/?kind=position` | Cambios guardados (10 por página). El perfil pide solo `position`; `kind` también acepta `registration`, `category` y `evaluation` | admin, entrenador a cargo |
| `GET /players/{id}/performance/` | Datos de las dos gráficas | admin, entrenador a cargo |
| `GET /players/me/performance/` | Su propia evolución | deportista |
| `GET, POST /players/{id}/videos/` | Listar y subir (`multipart`, campo `video`) | admin, entrenador a cargo |
| `DELETE /players/{id}/videos/{video}/` | Eliminar | admin, quien lo subió |

`{id}` es el UUID del deportista. El acceso por categoría usa la misma regla de las evaluaciones (`apps/trainings/coach_scope.py`).

### Modelos (app `players`)

- `PlayerObservation` (`player_observations`): al eliminar se desactiva (`is_active`). `notified_at` evita repetir el aviso.
- `PlayerHistoryEvent` (`player_history_events`): solo se agregan filas. Lo escribe únicamente `apps/players/history/recorder.py`, en la misma transacción del cambio: desde `PlayerProfile.save()` y con señales de `ExerciseRating`, `PhysicalTestResult`, `CategoryGroup` y `Category`.
- `PlayerVideo` (`player_videos`): al eliminar se desactiva; el archivo permanece en el almacenamiento. La URL es personal, dura entre 6 y 12 horas y el permiso se comprueba en cada petición (`apps/core/media.py`, tipo `player-video`).

`QuerySet.update()` y `bulk_create()` sobre perfiles o resultados **no** pasan por el registro. Hoy ningún código los usa así; si se agregan, hay que registrar el cambio a mano.

Guardar calificaciones en lote y guardar una evaluación física ahora es todo o nada: si falla un dato, no se guarda ninguno.

### Migraciones

| Migración | Contenido |
|---|---|
| `notifications.0006_observation_shared_kind` | Nuevo tipo de aviso |
| `players.0008_playerobservation` | Tabla de observaciones |
| `players.0009_playerhistoryevent` | Tabla de trazabilidad |
| `players.0010_backfill_player_history` | Carga los valores iniciales. Al revertir, borra solo esos |
| `players.0011_playervideo` | Tabla de videos |

Todas agregan y se pueden revertir. Revertir `0008`, `0009` u `0011` elimina su tabla con lo que se haya guardado.

### Orden de despliegue

1. Copia de seguridad de la base de datos.
2. Backend: código nuevo, `python manage.py migrate` y reinicio. Lo que se evalúe entre la migración y el reinicio no quedaría en la trazabilidad; conviene hacerlo sin nadie calificando.
3. Frontend. Si se publica antes que el backend, el perfil muestra errores en estas secciones.
