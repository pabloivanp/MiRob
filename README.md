# MiRob

MiRob es una app para controlar tu consumo diario de calorías y no pasarte con los postres. Funciona en cualquier teléfono con navegador, sin cuentas y sin servidor: todo lo que anotas queda guardado solo en tu propio teléfono.

## Qué hace

- **Bienvenida la primera vez:** pide género, estatura, peso y edad (opcional), sugiere un límite diario de calorías y deja fijar el tuyo, más una meta de proteína y un peso meta opcional.
- **Anillo del día:** calorías consumidas frente al límite, con un punto que marca dónde deberías ir a esta hora. Verde si vas bien, amarillo si vas sobre el ritmo, rojo si pasaste el límite.
- **Anotar comidas:** desde una lista de alimentos comunes en Chile, escribiendo cualquier alimento con sus calorías, con una foto, o contándole a Gemini qué comiste con tus palabras.
- **Te caben hoy:** alimentos de la lista que caben en lo que te queda, primero los de más proteína cuando te falta.
- **Energía gastada:** anota tus calorías activas a mano o importa el CSV de actividades de Garmin Connect. Si quieres, se suman a tu límite del día.
- **Peso y semana:** registro de peso y un gráfico de los últimos 7 días.
- **Respaldo:** guarda y carga un archivo con tus datos, para cambiar de teléfono sin perder nada.

## Fotos y texto con Gemini

MiRob puede reconocer la comida de una foto, o de lo que escribes ("almorcé una cazuela con una marraqueta"), y estimar las calorías y la proteína de esa porción. Lo hace con Gemini de Google.

Como MiRob es una página sin servidor, cada persona usa su propia clave de Gemini:

1. Entra a [Google AI Studio](https://aistudio.google.com/apikey) con tu cuenta de Google y crea una clave de API (es gratis, con un límite de usos por día).
2. En MiRob, toca "Anotar comida" › "Foto" o "Escribe qué comiste", y pega la clave.

La clave queda guardada solo en tu teléfono y no entra en los respaldos. Cada foto o texto viaja directo de tu teléfono a Google. Con la clave gratuita, Google puede usar lo que envías para mejorar sus productos. El resultado es una estimación: MiRob te deja revisar y corregir los números antes de anotar.

## Garmin

MiRob no se conecta directo a Garmin Connect. Garmin solo da esa conexión a empresas aprobadas en su programa de desarrolladores, y exige un servidor que reciba los datos. MiRob es una página sin servidor, así que por ahora hay dos caminos:

1. En la app Garmin Connect, mira tus "Calorías activas" del día y anótalas en MiRob.
2. En connect.garmin.com, ve a Actividades › Todas las actividades › Exportar CSV, y elige ese archivo en MiRob. Se suman las calorías de las actividades de cada día.

## Instalar en el teléfono

Abre la dirección de MiRob en el navegador.

- **iPhone:** en Safari, toca Compartir y luego "Agregar a inicio".
- **Android:** en Chrome, toca el menú y luego "Instalar app".

## Publicar

Es un sitio estático: `index.html`, `styles.css`, `app.js`, `foods.js`, `sw.js`, `manifest.webmanifest` y la carpeta `icons`. Se puede publicar tal cual en GitHub Pages, Netlify o cualquier hosting estático con HTTPS.

Cuando cambies un archivo, sube el número de `CACHE` en `sw.js` para que los teléfonos bajen la versión nueva.

## Privacidad

Los datos se guardan en el `localStorage` del navegador de cada persona. MiRob no envía nada a ninguna parte. Las calorías de los alimentos son aproximadas y la sugerencia de límite es una estimación (fórmula de Mifflin-St Jeor); no reemplaza una indicación médica o de nutricionista.
