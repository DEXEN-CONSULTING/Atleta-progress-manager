# Notación de sesiones de natación, ciclismo y carrera

> **Estado:** Decidido (ver [decisiones.md](decisiones.md), D7 y D15). **Última revisión:** 2026-12-02.

## 1. ¿Hay un estándar en México?

**No hay una norma única.** No encontramos un glosario oficial de las federaciones mexicanas. Lo que se usa son
convenciones del mundo hispanohablante, con variantes por entrenador. Todas siguen el mismo esqueleto:

```
[repeticiones ×] distancia o tiempo + intensidad (zona, ritmo, potencia o RPE) + descanso o salida
```

La referencia más cercana al cliente es su propio sistema (AIYM, usado por coaches en Yucatán), que escribe así:

| Ejemplo real de AIYM | Lectura |
|---|---|
| `400 Mts Zona 1` | 400 m continuos en zona 1 |
| `4 x 25 Mts Zona 4 r'=20 Seg` | 4 repeticiones de 25 m en zona 4, 20 s de descanso entre cada una |
| `3 x 4 Min Zona 4 r'=1 Min` | 3 repeticiones de 4 min en zona 4, 1 min de recuperación |
| `15 Min Zona 1` | 15 min continuos en zona 1 |
| `Drills técnica` / `Estiramientos post Nado` | Bloques sin medida, solo indicación |
| `Los cuatro 25s son progresivos z3 a z4` | Nota del coach sobre un bloque |

## 2. Convenciones por disciplina

### Natación
- **Distancia en metros** (25 / 50 / 100…). Si no se dice el estilo, es **libre (crol)**.
- **Descanso** (`D/20"`, `r'=20 Seg`): pausa fija después de cada repetición.
- **Salida o intervalo** (`c/1:45`, "cada 1:45"): el reloj incluye nado + descanso; quien nada más rápido
  descansa más. Es muy común en clubes; **hay que soportar las dos formas**.
- **Estilos:** libre, dorso o espalda, pecho, mariposa y combinado (CI). **Variantes:** patada, brazada o
  *pull* (con pull buoy), técnica o *drills*. **Material:** pull buoy, paletas, aletas, tabla, snorkel.
- **Intensidad:** zonas (1–8 en el método del cliente; A1/A2/A3 o R1–R4 en otras escuelas) o ritmo por 100 m.
- Bloques repetidos: `2 × (4 × 50 m)` con descanso entre bloques.

### Carrera
- **Distancia** en metros o km, **tiempo** en minutos y segundos (`4'`, `30"`, o `4 min`, `30 s`).
- **Recuperación** (`R`, `rec.`, `r'=`): entre repeticiones; entre bloques suele marcarse aparte
  (`2 × (5 × 300) R1' R2 3'`).
- **Intensidad:** zona (Z1–Z5…Z8), **ritmo en min/km** (`4:30/km`), FC, o ritmos nombrados (rodaje,
  umbral, ritmo de 10K).
- Recuperación activa (trote) o pasiva (parado), cuando importa.

### Ciclismo
- Más por **tiempo** que por distancia (sobre todo en rodillo); en ruta también en km.
- **Intensidad:** zona de FC, **% de FTP** o vatios (con potenciómetro) o RPE. El sistema de zonas cambia
  (Coggan 7, 5 de FC, 8 del método del cliente), por eso la zona siempre se interpreta con las zonas del
  atleta.
- **Cadencia** en rpm cuando aplica (`90–100 rpm`). Ambiente: rodillo (indoor) o ruta.

## 3. Cómo lo resolvemos en Atleta

1. **Se guarda estructurado, se muestra como texto.** La sesión es una lista de pasos con datos (ver
   [plan-fase-1.md](plan-fase-1.md) §3). La app genera el texto con la notación de abajo. Así la vista se lee
   como la que el coach ya conoce, pero el sistema puede sumar volumen por zona, validar y, más adelante,
   mandar la sesión al reloj.
2. **Un formato legible para amateurs**, sin abreviaturas crípticas (`r'=`), con unidades explícitas:

| Dato | Se muestra | Ejemplo |
|---|---|---|
| Repeticiones | `N ×` | `4 × 25 m` |
| Distancia | `m` hasta 999, `km` desde 1000 | `400 m`, `10 km` |
| Tiempo | `min` y `s` | `15 min`, `4 min 30 s` |
| Zona | `Z` + número, con el rango del atleta al lado si existe | `Z4 (165–172 lpm)` |
| Rango de zonas | `Z3–Z4` | `progresivo Z3–Z4` |
| Ritmo (carrera) | `min/km` | `4:30/km` |
| Ritmo (natación) | `/100 m` | `1:45/100 m` |
| Potencia | `% FTP` o `W` | `90 % FTP` |
| Cadencia | `rpm` | `90 rpm` |
| Descanso fijo | `desc.` | `desc. 20 s` |
| Salida | `c/` | `c/1:45` |
| Bloque | paréntesis | `2 × (5 × 300 m Z4 · desc. 1 min) · desc. entre series 3 min` |
| Estilo y material (natación) | después de la distancia | `4 × 100 m pull · pull buoy` |

3. **Leyenda siempre a mano:** en la vista de la sesión, un "?" explica Z, `desc.` y `c/`.
4. **Zonas por número** en la prescripción (lo que hace el cliente) y **traducción al rango del atleta** en la
   vista (FC, ritmo o potencia según la disciplina). Si el atleta no tiene zonas, se muestra solo `Z4`.

## Fuentes

- Capturas de AIYM (demo del 24-nov-2026, Notion "App de entrenamiento").
- [Natación MarKastle — Nomenclatura](https://www.natacionmarkastle.com/p/nomenclatura-de-los-entrenamientos.html)
  (`D/` descanso, `c/` salida, A1–A3).
- [TheSwimet — Tipos de series](https://theswimet.com/tipos-de-series-2/) (descanso fijo contra intervalo fijo).
- [masnatacion — Tabla de series](https://www.masnatacion.com/entrenamiento/calculadoras/tabla-series) (R1–R4, `@`).
- [Trajes Neopreno — Entrenamientos](https://trajesneopreno.es/wp-content/uploads/2023/07/TN-49-entrenamientos-v3.pdf)
  (sin estilo = crol).
- [Foro Atletismo — Notación en los entrenamientos](https://www.foroatletismo.com/foro/entrenamiento/11472-notaci-n-en-los-entrenamientos.html)
  (`2 x (5×300) 1´R 2´R2`).
- [TrainerRoad — Sweet spot](https://www.trainerroad.com/es-419/sweet-spot-training) (% FTP, zonas de potencia).
