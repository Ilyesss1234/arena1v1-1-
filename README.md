# ARENA 1v1

Shooter 3D multijugador por navegador (Three.js + Node.js + Socket.IO).

## Arrancar
    npm install
    npm start
Abre http://localhost:3000 (dos pestañas o dos PC en la misma red: http://IP-DEL-PC:3000).

## Controles
WASD mover · ratón apuntar · clic disparar · clic derecho zoom · Espacio saltar · Shift correr · C agacharse
R recargar · 1/2/3 armas · Q pared · F suelo · E rampa · X cono (clic para colocar, mantén clic para construir seguido) · V material · G editar · Esc pausa
Todas las teclas se pueden cambiar en Configuración.

## Construcción y edición
- Rejilla fija 4x4x3. Pared: borde de tu casilla hacia donde miras. Rampa: casilla de delante. Suelo/cono: mirando al frente = casilla de delante a altura de pared; arriba = techo sobre ti; abajo = mismo nivel.
- Se dibuja al instante (predicción) y el servidor confirma o rechaza.
- Editar: apunta a una pieza, mantén G, haz clic/arrastra sobre casillas (rojo = eliminar, verde = restaurar), clic derecho = reiniciar, suelta G = se aplica.

## Arquitectura
- server.js: salas, rondas (primero a 3), bots, validación de movimiento, disparos (hitscan con dispersión en servidor),
  munición/recarga, construcción y daño a estructuras. Tick de 20 Hz.
- public/shared/game.js: mapa, colisiones y raycast, usados igual por cliente y servidor.
- public/js/character.js: humanoide animado y armas. public/js/main.js: render, entrada, red y HUD.
