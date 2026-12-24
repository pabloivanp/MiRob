# MiRob

MiRob es una app para controlar tu consumo diario de calorías y no pasarte con los postres. Funciona en cualquier teléfono con navegador, sin cuentas y sin servidor: todo lo que anotas queda guardado solo en tu propio teléfono.

## Qué hace

- **Bienvenida la primera vez:** pide género, estatura, peso y edad (opcional), sugiere un límite diario de calorías y deja fijar el tuyo, más una meta de proteína y un peso meta opcional.
- **Anillo del día:** calorías consumidas frente al límite, con un punto que marca dónde deberías ir a esta hora. Verde si vas bien, amarillo si vas sobre el ritmo, rojo si pasaste el límite.
- **Anotar comidas:** desde una lista de alimentos comunes en Chile, escribiendo cualquier alimento con sus calorías, con una foto, o contándole a Gemini qué comiste con tus palabras.
- **Te caben hoy:** alimentos de la lista que caben en lo que te queda, primero los de más proteína cuando te falta.
- **Energía gastada:** anota tus calorías activas a mano o importa tus actividades de Garmin, Strava o TrainingPeaks. Si quieres, se suman a tu límite del día.
- **Peso y semana:** registro de peso y un gráfico de los últimos 7 días.
- **Respaldo:** guarda y carga un archivo con tus datos, para cambiar de teléfono sin perder nada.

## Fotos y texto con Gemini

MiRob puede reconocer la comida de una foto, o de lo que escribes ("almorcé una cazuela con una marraqueta"), y estimar las calorías y la proteína de esa porción. Lo hace con Gemini de Google.

Como MiRob es una página sin servidor, cada persona usa su propia clave de Gemini:

1. Entra a [Google AI Studio](https://aistudio.google.com/apikey) con tu cuenta de Google y crea una clave de API (es gratis, con un límite de usos por día).
2. En MiRob, toca "Anotar comida" › "Foto" o "Escribe qué comiste", y pega la clave.

La clave queda guardada solo en tu teléfono y no entra en los respaldos. Cada foto o texto viaja directo de tu teléfono a Google. Con la clave gratuita, Google puede usar lo que envías para mejorar sus productos. El resultado es una estimación: MiRob te deja revisar y corregir los números antes de anotar.

## Gasto de energía: Garmin, Strava y TrainingPeaks

MiRob no se conecta directo a estas cuentas. Garmin y TrainingPeaks solo dan conexión a empresas aprobadas, y Strava exige una clave secreta que no puede ir en una página pública sin servidor. Lo que sí funciona es descargar las actividades y elegir el archivo en MiRob (⌚ Importar). Se suman las calorías de cada día.

- **Garmin Connect:** en connect.garmin.com, Actividades › Todas las actividades › Exportar CSV. También puedes anotar a mano tus "Calorías activas".
- **Strava:** en strava.com, Ajustes › Mi cuenta › Descargar tu cuenta, y elige el archivo `activities.csv` del .zip que llega por correo. Para una sola actividad con GPS, agrega `/export_tcx` a su dirección y elige el `.tcx`. Strava deja vacías las calorías de algunas actividades; esas no se suman.
- **TrainingPeaks:** en trainingpeaks.com, Settings › Export Data › Workout Summary. Si un entrenamiento no trae calorías, se usa su energía en kJ como estimación (1 kJ ≈ 1 kcal, válido sobre todo en bicicleta con potenciómetro).

### Strava conectado una sola vez

Con un servidor pequeño y gratis en Cloudflare, cada persona puede tocar **Conectar con Strava** una vez y MiRob trae sus calorías cada vez que se abre. La guía para publicarlo está en [`servidor/README.md`](servidor/README.md). El botón aparece cuando `config.js` tiene la dirección del servidor.

### Apple Watch, Salud del iPhone y Samsung Health

Una página web no puede leer la app Salud del iPhone, Health Connect ni Samsung Health. Hay dos caminos:

- **iPhone y Apple Watch:** crea un atajo en la app Atajos con "Buscar muestras de salud" (Energía activa, desde hoy), "Calcular estadísticas" (Suma) y "Copiar al portapapeles". Después, en MiRob, toca Energía gastada › Anotar › Pegar. Si un atajo abre MiRob en el navegador con `?activas=350` al final de la dirección, MiRob anota ese número como energía de hoy.
- **Samsung Health:** anota a mano las "Calorías de actividad", o en Samsung Health toca ⋮ › Ajustes › Descargar datos personales y elige en MiRob el archivo con "calories_burned" en el nombre.

### athletedata

athletedata junta tus datos de Garmin, TrainingPeaks y otras apps y los conecta con asistentes como Claude. No publica una forma para que otras apps lean tu cuenta, así que MiRob todavía no puede conectarse a athletedata. El menú Importar tiene un enlace a su sitio.

## Instalar en el teléfono

Abre la dirección de MiRob en el navegador.

- **iPhone:** en Safari, toca Compartir y luego "Agregar a inicio".
- **Android:** en Chrome, toca el menú y luego "Instalar app".

## Publicar

Es un sitio estático: `index.html`, `styles.css`, `app.js`, `foods.js`, `sw.js`, `manifest.webmanifest` y la carpeta `icons`. Se puede publicar tal cual en GitHub Pages, Netlify o cualquier hosting estático con HTTPS.

Cuando cambies un archivo, sube el número de `CACHE` en `sw.js` para que los teléfonos bajen la versión nueva.

## Privacidad

Los datos se guardan en el `localStorage` del navegador de cada persona. MiRob no envía nada a ninguna parte. Las calorías de los alimentos son aproximadas y la sugerencia de límite es una estimación (fórmula de Mifflin-St Jeor); no reemplaza una indicación médica o de nutricionista.
