# Guía: conectar MiRob con Strava

Con esto, cada persona toca **Conectar con Strava** una sola vez en MiRob, y desde ahí MiRob trae las calorías de sus actividades cada vez que se abre.

Hay que hacerlo una sola vez. Lo hace quien publica MiRob, porque la clave secreta de Strava queda en su cuenta de Cloudflare y nunca en el código público.

**Costo:** necesitas una suscripción de Strava. Cloudflare Workers es gratis para este uso (hasta 100.000 llamadas al día).

**Límite:** al principio solo tu cuenta de Strava puede conectarse. Desde el panel de la API de Strava puedes subirlo a 10 personas. Para más de 10, hay que mandar la app a revisión de Strava.

---

## 1. Crea el servidor en Cloudflare

1. Crea una cuenta gratis en [dash.cloudflare.com](https://dash.cloudflare.com/).
2. Ve a **Workers & Pages › Create › Create Worker** (empieza desde "Hello World").
3. Ponle de nombre `mirob-strava` y toca **Deploy**.
4. Toca **Edit code**, borra todo lo que hay y pega el contenido de [`worker.js`](worker.js). Toca **Deploy**.
5. Copia la dirección del servidor. Se ve así: `https://mirob-strava.TU-USUARIO.workers.dev`

## 2. Crea la app en Strava

1. Entra a [strava.com/settings/api](https://www.strava.com/settings/api) con tu cuenta de Strava.
2. Completa:
   - **Application Name:** MiRob
   - **Category:** la que más se parezca
   - **Website:** `https://pabloivanp.github.io/MiRob/`
   - **Authorization Callback Domain:** solo el dominio del servidor, sin `https://`, por ejemplo `mirob-strava.TU-USUARIO.workers.dev`
3. Sube un ícono (puedes usar `icons/icon-512.png` de este repositorio) y acepta los términos de la API de Strava.
4. Strava te muestra un **Client ID** y un **Client Secret**. El Client Secret no se comparte con nadie, ni por chat.

## 3. Pega las claves en Cloudflare

En tu Worker, ve a **Settings › Variables and Secrets › Add** y crea estas cuatro:

| Nombre | Tipo | Valor |
| --- | --- | --- |
| `STRAVA_CLIENT_ID` | Text | El Client ID de Strava |
| `STRAVA_CLIENT_SECRET` | Secret | El Client Secret de Strava |
| `APP_URL` | Text | `https://pabloivanp.github.io/MiRob/` |
| `WEBHOOK_TOKEN` | Secret | Una palabra secreta que inventes, larga y sin espacios |

Toca **Deploy** para guardar.

Para revisar que funciona, abre la dirección del servidor en el navegador. Debe decir "MiRob · servidor de Strava funcionando."

## 4. Avisa a Strava cuando alguien se desconecte

Strava exige que la app reciba un aviso cuando alguien quita el permiso. Abre una sola vez, en el navegador:

```
https://mirob-strava.TU-USUARIO.workers.dev/webhook/registrar?token=TU_WEBHOOK_TOKEN
```

Debe responder con `"ok": true`.

## 5. Activa el botón en MiRob

Edita [`config.js`](../config.js) y pon la dirección del servidor, sin `/` al final:

```js
window.MIROB_CONFIG = {
  stravaServidor: 'https://mirob-strava.TU-USUARIO.workers.dev'
};
```

Desde ese momento aparece **Conectar con Strava** en la tarjeta "Energía gastada hoy".

## 6. Deja entrar a más personas

En [strava.com/settings/api](https://www.strava.com/settings/api), sube la capacidad de la app de 1 a 10 personas. Para más de 10, usa el formulario de revisión que Strava muestra ahí.

---

## Qué hace el servidor

- Guarda solo el Client ID y el Client Secret. No guarda datos de nadie.
- Los permisos de cada persona quedan en su propio teléfono.
- Cuando MiRob pide las calorías, el servidor se las pide a Strava y se las devuelve solo a esa persona.
- MiRob no reemplaza un día que la persona anotó a mano o importó de otra app.

## Reglas de Strava que conviene revisar

- Los datos de cada persona solo se pueden mostrar a esa misma persona.
- El botón y el nombre de Strava deben seguir sus reglas de marca (Brand Guidelines, enlazadas en [developers.strava.com](https://developers.strava.com/docs/getting-started/)).
- Hoy la API de Strava no cobra, pero sus [condiciones de la API](https://www.strava.com/api-agreement) permiten que cobre más adelante, avisando antes, o que corte el acceso.
