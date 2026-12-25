# Requisitos de captura para Blender · Captura 3D

Este documento dice **qué necesita Blender** para reconstruir la calle Sucre de Piñas con hiperrealismo: la geometría de cada fachada, la iglesia y su torre, el monumento, los materiales, la escala real y la luz del lugar. La app Captura 3D **lee este archivo** y arma con él el plan que guía a quien captura: estaciones, recorridos, tomas, preguntas y medidas. Para cambiar lo que la app pide, se cambia el bloque `plan` del final.

## 1. Qué necesita Blender y para qué

| Necesidad | Para qué sirve en Blender | Cómo se captura |
|---|---|---|
| Geometría de fachadas | Malla 3D precisa de cada edificio (fotogrametría) | Estaciones cada 3 m por acera, con 70 a 80 % de superposición entre fotos |
| Pisos altos y aleros | Que el modelo no quede "cortado" arriba | Tomas hacia arriba desde la acera opuesta |
| Iglesia y torre | Pieza principal de la escena; la torre es muy alta y necesita varias alturas | Arco de 12 puntos frente a la fachada, con 4 alturas por punto, y fotos de detalle |
| Monumento | Objeto aislado: necesita vuelta completa | 16 puntos alrededor, 3 alturas |
| Materiales (PBR) | Texturas realistas: color, relieve y rugosidad | Fotos de frente a 1 m, con luz pareja, sin sombras y con una hoja blanca de referencia |
| Pisos y bordillos | Calzada, aceras, adoquín, tapas y pintura vial | Pasada mirando al piso |
| Escala real | Que una puerta mida lo que mide | Medidas con cinta: anchos, alto de puerta, bordillo y estatura de referencia |
| Luz y cielo | Iluminación creíble (referencia para el HDRI y el color del cielo) | Giro de 360° en el centro de la calle, hacia el horizonte y el cielo |
| Elementos urbanos | Letreros legibles, postes, cables, semáforos y bancas para vestir la escena | Pasada de frente a cada elemento |
| Vegetación | Árboles reconocibles (forma, corteza, hojas) | Pasada de árboles: entero, tronco y hojas |
| Calle limpia | Quitar autos y personas del modelo | Repetir las tomas tapadas; varias fotos del mismo punto ayudan a borrarlos |
| Ambiente | Referencia para animar personas y vehículos típicos | Pasada de ambiente, de lejos, sin caras en primer plano |

## 2. Reglas de calidad (valen para todas las fotos)

1. **Misma luz**: hacer todo en una mañana nublada o temprano, sin sol directo. Si sale el sol fuerte, pausar y seguir otro día a la misma hora.
2. **Sin zoom**, siempre la cámara principal. No usar modo retrato ni filtros.
3. **Quieto al disparar**: la app solo toma la foto cuando el celular está firme y nítido.
4. **Superposición**: cada parte de una fachada debe salir en al menos 3 fotos desde puntos distintos.
5. **Nada tapado**: si un auto o una persona tapa una fachada, esperar y repetir la toma.
6. **Medidas en metros**, con coma decimal (por ejemplo, 2,10).

## 3. Qué entrega la app

- Fotos con nombre por estación y toma (`D05_frente-arriba_123.jpg`, `IG03_torre_456.jpg`).
- Un JSON con la posición planificada de cada foto (metros desde el inicio y a cada lado del eje), el giro y la inclinación pedidos y medidos, el GPS, las medidas con cinta y las respuestas en el sitio.
- Con eso, en la PC: máscaras de autos y personas, reconstrucción (COLMAP o Meshroom), escala real con las medidas e importación a Blender.

## 4. Plan que lee la app

Bandas de inclinación (beta del celular, 90 = vertical): `muyarriba` 118–140, `arriba` 102–125, `medio` 80–100, `abajo` 55–77. El giro se mide en grados respecto de la toma que calibra (+ derecha, − izquierda).

```json
{
  "version": "2026-12-25",
  "bandas": {"muyarriba": [118, 140], "arriba": [102, 125], "medio": [80, 100], "abajo": [55, 77]},
  "lineas": [
    {"id": "der", "tipo": "calle", "nombre": "Acera derecha", "letra": "D", "paso_m": 3,
     "texto": "Camina por la acera derecha, de espaldas al inicio.",
     "tomas": [
       {"id": "frente", "giro": -90, "banda": "medio", "texto": "Gira a tu izquierda, de frente a la acera de enfrente"},
       {"id": "frente-arriba", "giro": -90, "banda": "arriba", "texto": "Sube el celular a los pisos altos de enfrente"},
       {"id": "frente-abajo", "giro": -90, "banda": "abajo", "texto": "Baja el celular a la vereda de enfrente"},
       {"id": "diag-adelante", "giro": -45, "banda": "medio", "texto": "Gira en diagonal hacia adelante"},
       {"id": "diag-atras", "giro": -135, "banda": "medio", "texto": "Gira en diagonal hacia atrás"}]},
    {"id": "izq", "tipo": "calle", "nombre": "Acera izquierda", "letra": "I", "paso_m": 3,
     "texto": "Cruza y camina por la acera izquierda, de espaldas al inicio.",
     "tomas": [
       {"id": "frente", "giro": 90, "banda": "medio", "texto": "Gira a tu derecha, de frente a la acera de enfrente"},
       {"id": "frente-arriba", "giro": 90, "banda": "arriba", "texto": "Sube el celular a los pisos altos de enfrente"},
       {"id": "frente-abajo", "giro": 90, "banda": "abajo", "texto": "Baja el celular a la vereda de enfrente"},
       {"id": "diag-adelante", "giro": 45, "banda": "medio", "texto": "Gira en diagonal hacia adelante"},
       {"id": "diag-atras", "giro": 135, "banda": "medio", "texto": "Gira en diagonal hacia atrás"}]},
    {"id": "cen", "tipo": "calle", "nombre": "Centro de la calle", "letra": "C", "paso_m": 6,
     "texto": "Solo cuando no pasen autos. Si hay tráfico, salta esta línea o hazla con un ayudante que vigile.",
     "tomas": [
       {"id": "derecha", "giro": 90, "banda": "medio", "texto": "Gira a tu derecha, a las fachadas de ese lado"},
       {"id": "derecha-arriba", "giro": 90, "banda": "arriba", "texto": "Sube el celular a los pisos altos"},
       {"id": "izquierda", "giro": -90, "banda": "medio", "texto": "Gira a tu izquierda, a las fachadas de ese lado"},
       {"id": "izquierda-arriba", "giro": -90, "banda": "arriba", "texto": "Sube el celular a los pisos altos"},
       {"id": "atras", "giro": 180, "banda": "medio", "texto": "Date la vuelta, mirando hacia el inicio de la calle"}]},
    {"id": "igl", "tipo": "orbita", "nombre": "Iglesia: fachada y torre", "letra": "IG", "puntos": 12, "pasos": 4,
     "texto": "Párate en la acera de enfrente de la iglesia, a la izquierda de la puerta principal, a unos 15 a 20 m. Recorrerás un arco hacia tu derecha sin acercarte ni alejarte.",
     "mover": "Da {pasos} pasos hacia tu derecha, a la misma distancia de la iglesia",
     "tomas": [
       {"id": "centro", "giro": 0, "banda": "medio", "texto": "Apunta a la puerta principal de la iglesia y quédate quieto", "calibra": true},
       {"id": "alto", "giro": 0, "banda": "arriba", "texto": "Sube a la parte alta de la fachada"},
       {"id": "torre", "giro": 0, "banda": "muyarriba", "texto": "Sube hasta la cruz de la torre"},
       {"id": "base", "giro": 0, "banda": "abajo", "texto": "Baja a las gradas y la base"}]},
    {"id": "mon", "tipo": "orbita", "nombre": "Monumento", "letra": "MO", "puntos": 16, "pasos": 2,
     "texto": "Párate a unos 4 m del monumento. Darás una vuelta completa hacia tu derecha.",
     "mover": "Da {pasos} pasos hacia tu derecha, a la misma distancia del monumento",
     "tomas": [
       {"id": "centro", "giro": 0, "banda": "medio", "texto": "Apunta al centro del monumento y quédate quieto", "calibra": true},
       {"id": "alto", "giro": 0, "banda": "arriba", "texto": "Sube hasta la punta del monumento"},
       {"id": "base", "giro": 0, "banda": "abajo", "texto": "Baja a la base"}]},
    {"id": "cie", "tipo": "orbita", "nombre": "Luz y cielo del lugar", "letra": "CI", "puntos": 1, "pasos": 0,
     "texto": "En el centro de la calle, sin autos, a media cuadra. Giras en tu lugar: sirve para iluminar la escena en Blender.",
     "mover": "",
     "tomas": [
       {"id": "h000", "giro": 0, "banda": "medio", "texto": "Apunta hacia el final de la calle y quédate quieto", "calibra": true},
       {"id": "c000", "giro": 0, "banda": "arriba", "texto": "Sube al cielo"},
       {"id": "c045", "giro": 45, "banda": "arriba", "texto": "Gira un poco a la derecha, mirando al cielo"},
       {"id": "c090", "giro": 90, "banda": "arriba", "texto": "Sigue girando a la derecha"},
       {"id": "c135", "giro": 135, "banda": "arriba", "texto": "Sigue girando a la derecha"},
       {"id": "c180", "giro": 180, "banda": "arriba", "texto": "Sigue girando, ahora de espaldas al final"},
       {"id": "c225", "giro": -135, "banda": "arriba", "texto": "Sigue girando a la derecha"},
       {"id": "c270", "giro": -90, "banda": "arriba", "texto": "Sigue girando a la derecha"},
       {"id": "c315", "giro": -45, "banda": "arriba", "texto": "Último giro, casi de vuelta al inicio"}]}
  ],
  "pasadas": [
    {"id": "ig", "titulo": "Iglesia: detalles", "objetivo": 50, "icono": {"py": 61, "a": -90, "l": 14},
     "texto": "De frente y a 2 o 3 m: puertas, ventanas y vitrales, cornisas, molduras, reloj, campanario, cruz, rejas y gradas. Cada detalle en 3 fotos: de frente y un poco a cada lado."},
    {"id": "tx", "titulo": "Materiales y texturas", "objetivo": 80, "icono": {"py": 61, "a": 90, "l": 9},
     "texto": "A 1 m, de frente y sin sombra: paredes, pintura, cerámica, piedra, madera, metal, vidrio, barandas. En la primera foto sostén una hoja blanca junto a la pared (sirve para el color real)."},
    {"id": "pi", "titulo": "Pisos y bordillos", "objetivo": 40, "icono": {"py": 61, "a": 90, "l": 6},
     "texto": "Apunta al piso: asfalto, adoquín, aceras, bordillos, rampas, tapas de alcantarilla, rejillas y la pintura de la calle."},
    {"id": "le", "titulo": "Letreros y elementos urbanos", "objetivo": 60, "icono": {"py": 61, "a": 90, "l": 14},
     "texto": "De frente a cada letrero, señal, semáforo, poste, luminaria, banca, basurero, toldo y reja. Que se lea el letrero."},
    {"id": "ar", "titulo": "Árboles y plantas", "objetivo": 20, "icono": {"py": 19, "a": -90, "l": 14},
     "texto": "Cada árbol: una foto entero, una del tronco de cerca y una de las hojas. También jardineras y macetas."},
    {"id": "po", "titulo": "Portales y corredores", "objetivo": 60, "icono": {"py": 71, "a": 0, "l": 20},
     "texto": "Recorre por dentro los portales. Apunta a los lados, al techo y al piso."},
    {"id": "es", "titulo": "Referencias de escala", "objetivo": 15, "icono": {"py": 61, "a": 90, "l": 20},
     "texto": "Extiende la cinta en la vereda y fotografíala. Luego la persona de referencia de pie junto a una puerta y junto a un árbol, de cuerpo entero y de frente."},
    {"id": "am", "titulo": "Ambiente: autos y personas", "objetivo": 25, "icono": {"py": 61, "a": -90, "l": 40},
     "texto": "Solo como referencia para la animación. Desde una esquina, deja pasar los autos, motos y peatones típicos. Tómalos de lejos, sin acercarte a las caras."},
    {"id": "no", "titulo": "Noche (opcional)", "objetivo": 20, "icono": {"py": 61, "a": -90, "l": 30},
     "texto": "Si puedes volver de noche: postes encendidos, letreros luminosos, ventanas y la iglesia iluminada. Sirve para una animación nocturna."}
  ],
  "preguntas": [
    {"id": "ancho_acera_der", "momento": "inicio", "lineas": ["der"], "campo": "m_vder", "tipo": "medida",
     "texto": "Mide con la cinta el ancho de la acera donde estás", "ayuda": "Desde el borde de la calle hasta la pared."},
    {"id": "ancho_acera_izq", "momento": "inicio", "lineas": ["izq"], "campo": "m_vizq", "tipo": "medida",
     "texto": "Mide con la cinta el ancho de esta acera", "ayuda": "Desde el borde de la calle hasta la pared."},
    {"id": "ancho_calzada", "momento": "inicio", "lineas": ["der", "izq", "cen"], "campo": "m_calzada", "tipo": "medida",
     "texto": "Mide el ancho de la calzada, de bordillo a bordillo", "ayuda": "Solo si no pasan autos. Si no puedes, toca No sé."},
    {"id": "alto_bordillo", "momento": "primera", "lineas": ["der", "izq"], "campo": "m_bordillo", "tipo": "medida",
     "texto": "Mide la altura del bordillo, del asfalto a la acera", "ayuda": "Suele estar entre 0,10 y 0,25 m."},
    {"id": "alto_puerta", "momento": "primera", "lineas": ["der", "izq"], "campo": "m_puerta", "tipo": "medida",
     "texto": "Mide el alto de la puerta más cercana", "ayuda": "Del piso al marco de arriba. Nos da la escala real del modelo."},
    {"id": "estatura_referencia", "momento": "primera", "lineas": ["der"], "campo": "m_persona", "tipo": "medida",
     "texto": "Si te acompaña alguien, ¿cuánto mide?", "ayuda": "Lo usaremos como referencia de altura en las fotos de escala."},
    {"id": "pisos_enfrente", "momento": "estacion", "cada": 4, "lineas": ["der", "izq"], "tipo": "opciones",
     "opciones": ["1", "2", "3", "4", "5", "6", "7", "8+"],
     "texto": "¿Cuántos pisos tiene el edificio que tienes enfrente?", "ayuda": "Cuenta desde la planta baja, incluida la terraza techada."},
    {"id": "material_enfrente", "momento": "estacion", "cada": 4, "lineas": ["der", "izq"], "tipo": "opciones",
     "opciones": ["Pintura lisa", "Ladrillo", "Cerámica", "Vidrio", "Piedra", "Madera", "Metal", "Mixto"],
     "texto": "¿Qué material domina en esa fachada?"},
    {"id": "distancia_iglesia", "momento": "inicio", "lineas": ["igl"], "tipo": "medida",
     "texto": "¿A cuántos metros estás de la puerta de la iglesia?", "ayuda": "Cuenta tus pasos: cada paso es unos 0,75 m."},
    {"id": "niveles_torre", "momento": "inicio", "lineas": ["igl"], "tipo": "opciones",
     "opciones": ["2", "3", "4", "5", "6", "7", "8", "9+"],
     "texto": "¿Cuántos niveles tiene la torre de la iglesia?", "ayuda": "Cuenta los cuerpos o pisos de la torre, sin la cruz."},
    {"id": "distancia_monumento", "momento": "inicio", "lineas": ["mon"], "tipo": "medida",
     "texto": "¿A cuántos metros estás del monumento?", "ayuda": "Cuenta tus pasos: cada paso es unos 0,75 m."},
    {"id": "alto_monumento", "momento": "inicio", "lineas": ["mon"], "tipo": "medida",
     "texto": "¿Cuánto mide de alto el monumento, más o menos?", "ayuda": "Compáralo con una persona o una puerta."}
  ]
}
```
