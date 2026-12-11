# Antara · Sistema del Nexo

Partidas de rol por turnos en línea para el mundo de Antara, con un DM. Se juega desde el navegador, en celular o computadora. La primera región es el Reino de Livan, y la capital es Valdren.

Nota: Aun no esta completo, y hay muchos errores.

## 0. Instalar y jugar en Windows

1. Instala Node.js y cloudflared una sola vez (en PowerShell):
   ```
   winget install OpenJS.NodeJS.LTS
   winget install Cloudflare.cloudflared
   ```
2. Haz doble clic en **`iniciar.bat`**. Arranca el servidor (ventana minimizada "Antara servidor", su registro queda en `servidor.log`) y el túnel de Cloudflare.
3. En la ventana aparece un enlace `https://algo-raro.trycloudflare.com`: ese es el que compartes. Tú puedes abrir `http://localhost:3000`.
4. Para apagar todo, cierra las dos ventanas (la del túnel y "Antara servidor").

**Si alguien olvida su contraseña** (las contraseñas se guardan cifradas y no se pueden ver): en la carpeta de la app abre PowerShell y escribe `node cambiar-clave.js NombreDeUsuario`. Pide la nueva sin mostrarla, la guarda y reinicia el servidor.

Para que no se caiga:
- Si el servidor se detiene por un error, se vuelve a levantar solo en 3 segundos (queda anotado en `servidor.log`). Los jugadores solo tienen que recargar la página.
- Si el túnel se corta o Cloudflare responde `429` (demasiados intentos seguidos), se vuelve a abrir solo en 30 segundos, **con un enlace nuevo** que aparece en la ventana.
- Mientras el juego está abierto, la computadora no se suspende (lo hace `despierto.ps1`, sin cambiar tu configuración de energía). Si es una laptop, déjala enchufada y no cierres la tapa, o en Opciones de energía elige "No hacer nada" al cerrar la tapa.
- Para tener siempre el mismo enlace hace falta un túnel con nombre (cuenta gratis de Cloudflare y un dominio propio).

**Si la carpeta está dentro de OneDrive:** la app guarda `database/` varias veces por minuto y OneDrive puede bloquear un archivo mientras lo sube. Si en `servidor.log` aparece `No se pudo guardar`, mueve la carpeta fuera de OneDrive (por ejemplo a `C:\Antara`) o pausa la sincronización de OneDrive mientras juegan. Haz copia de `database/` aparte.

## 1. Instalar en Ubuntu

Necesitas Node.js 18 o más nuevo (se recomienda la versión 22).

```bash
sudo apt update
sudo apt install -y curl unzip
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v        # debe decir v22.x (o v18 o más)
```

Descomprime y arranca:

```bash
unzip antara-nexo.zip
cd antara-nexo
npm install    # ya viene incluido, pero no está de más
npm start
```

Abre `http://localhost:3000` en esa computadora.

**La primera cuenta que se crea es la del DM.** Créala tú antes de pasar el enlace a los jugadores.

## 2. Jugar en la misma red (wifi de la casa)

Al arrancar, el servidor muestra una línea así: `En tu red (wifi): http://192.168.1.50:3000`. Los jugadores conectados a la misma wifi abren esa dirección.

Si no conectan, abre el puerto en el cortafuegos:

```bash
sudo ufw allow 3000/tcp
```

## 3. Jugar por internet gratis (túnel de Cloudflare)

No hace falta cuenta ni abrir puertos en el módem.

Instala `cloudflared` una vez:

```bash
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o cloudflared.deb
sudo dpkg -i cloudflared.deb
```

(En una Raspberry Pi o una computadora ARM usa `cloudflared-linux-arm64.deb`).

Cada vez que quieras jugar:

```bash
./iniciar.sh
```

Arranca el servidor y el túnel. En la terminal aparece un enlace como `https://algo-raro.trycloudflare.com`: ese es el que compartes con los jugadores. **El enlace cambia cada vez que lo abres.** Deja la terminal abierta mientras juegan.

También puedes hacerlo a mano en dos terminales: `npm start` en una y `cloudflared tunnel --url http://localhost:3000` en la otra.

## 4. Dejarlo siempre encendido (opcional)

Edita `antara.service` (cambia `TU_USUARIO` y la ruta) y luego:

```bash
sudo cp antara.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now antara
```

Para ver si está funcionando: `systemctl status antara`. El túnel lo sigues abriendo con `cloudflared tunnel --url http://localhost:3000`.

Si el puerto 3000 está ocupado: `PORT=4000 npm start`.

## 5. Carpetas

```
antara-nexo/
├── server.js            servidor: cuentas, partida y conexión en tiempo real
├── iniciar.sh           arranca servidor + túnel de Cloudflare
├── iniciar.bat          lo mismo en Windows (doble clic); reinicia servidor y túnel si se caen
├── despierto.ps1        evita que Windows se suspenda mientras se juega
├── Nexo/                la lógica del Sistema del Nexo
│   ├── reglas.js        atributos, valores calculados, niveles, reinos, monstruos, El Regreso
│   ├── dados.js         tiradas (d20, ventaja, 2d6+3, críticos)
│   ├── objetos.js       catálogo de objetos y lo que vende cada tienda según la zona
│   ├── partida.js       turnos simultáneos, combate, grupo, tiendas, epopeyas, observatorio
│   └── mundo.js         generación de las zonas y los mapas locales a partir de la región
├── public/              lo que ve el navegador
│   ├── index.html       primera pantalla: entrar o crear cuenta
│   ├── app.js           el juego
│   └── render.js        dibujo de los mapas
└── database/            los datos (haz copia de esta carpeta)
    ├── cuentas.json     usuarios (las contraseñas se guardan cifradas con scrypt)
    ├── sesiones.json    sesiones abiertas
    ├── partida.json     día y hora, objetos del DM en los mapas, combate, epopeya, registro
    ├── personajes/      un archivo por viajero
    ├── epopeyas.json    los portales a epopeyas (se puede editar)
    └── mapas/livan/     región, entornos de cada lugar y la ciudad de Valdren
```

**Copia de seguridad:** copia la carpeta `database`. **Empezar de cero:** con el servidor apagado, borra `cuentas.json`, `sesiones.json`, `partida.json` y lo que hay en `personajes/`.

## 6. Cómo se juega

**Jugadores**
- Crean su cuenta y su viajero: nombre, oficio, origen con su talento gratis, atributos (+3, +2, +1 y 0) y 3 puntos de talento. Empiezan en la plaza de Valdren con equipo básico y 40 esquirlas.
- **Hoja**: atributos, valores calculados (Vida, Defensa, Energía, bono de nivel, iniciativa, carga), heridas, talentos y portales. Al subir de nivel ahí se reparten los puntos.
- **Inventario**: equipar, beber pociones, engarzar runas, soltar objetos.
- **Fuera de combate**, todos eligen su acción en secreto: moverse (en la zona, caminar 1 hora o viajar todo el día), detenerse y abrir la casilla, buscar, descansar o esperar. Cuando todos eligieron, se aplica todo a la vez.
- En la zona cada uno ve 1 legua a su alrededor (10 × 10 casillas). Lo explorado queda en penumbra.
- **Mapa**: la región solo se ve con un mapa comprado. El del Cartógrafo Ilmar (Valdren) muestra toda la región. Las tiendas de los pueblos venden el de sus alrededores. En computadora el mapa aparece a la derecha.
- **Tiendas**: en los pueblos se toca un edificio y se entra (hay que estar a 12 casillas o menos). Lo que venden depende del tamaño del pueblo y de su entorno. En los puertos hay pescado barato, arpones y barcas. Cerca de las montañas, ropa de abrigo y picos. Cerca del bosque, arcos más baratos.
- **¿Se puede?** (en Acción): describe algo especial y el DM decide.
- **Viajar juntos**: los que se unen al grupo se mueven como una sola ficha y el guía decide a dónde.
- **Observatorio de Portales** (Valdren): muestra en el mapa el camino a cada portal, cuántas leguas y días son, y por dónde se pasa. Solo se puede entrar desde ahí a los portales donde ya estuviste en persona. Si ya completaste una epopeya repetible, desde ahí se repite.

**DM**
- Ve todo el mapa y se mueve con las pestañas y las flechas.
- **Poner** + tocar el mapa: enemigos (con sus valores calculados por nivel y categoría), cofres, personajes, trampas y notas. Pueden estar ocultos hasta que alguien los encuentre con Buscar.
- **Panel del DM**:
  - Viajeros: fichas, mover a un viajero, dar PX, esquirlas, objetos y talentos, y pedir pruebas.
  - Solicitudes: ¿Se puede?, servicios, contratos y epopeyas.
  - Combate: iniciar con o sin ataque sorpresa (se puede tirar sigilo), y mover y atacar con los enemigos en su turno.
  - Epopeya: tablero digital para pintar y cerrar el portal con El Regreso.
  - Mundo: contratos del gremio y cuentas.
- **Resolver turno**: aplica las acciones aunque falte alguien. Si un jugador se desconecta, el turno se resuelve sin esperarlo.
- **Epopeyas**: cuando un jugador pide entrar (en el portal o desde el observatorio), al DM le llega la solicitud y elige **tablero digital o físico**.

## 7. Editar las epopeyas

`database/epopeyas.json` tiene una entrada por portal:

| Campo | Qué es |
|---|---|
| `id` | identificador corto, sin espacios |
| `nombre` | nombre de la epopeya |
| `lugar` | nombre exacto del lugar del mapa donde está el portal |
| `rango` | 1, 2, 3… (decide PX, esquirlas y objetos que cruzan) |
| `dificultad` | `normal`, `difícil` o `pesadilla` |
| `repetible` | `true` si se puede repetir desde el observatorio |
| `nivelAvatar` | nivel con el que empiezan los avatares |
| `sellado` y `llave` | si necesita una llave para abrirse |
| `mundo`, `desc`, `objetivo` | textos que ven los jugadores |

Reinicia el servidor después de editarlo.
