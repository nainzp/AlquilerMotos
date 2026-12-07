# Semillas de desarrollo (solo desarrollo)

`sembrar-dev.ts` carga datos **ficticios** para probar el sistema en un equipo de desarrollo:

- Tres dueños ficticios y la flota de la planilla: ESCORPION II (`ESC2`), MELISSA I (`MEL1`),
  MISS NATALY II (`MNA2`), DEREK (`DER`, tanque de 18,5 galones) y CELI (`CEL`).
- Dos motoristas, una planillera, un jefe de playa y un vendedor.
- Un usuario por rol (administrador, secretaria, jefe de playa, planillera, motoristas, vendedor y
  un dueño), con Argon2id.

Uso, después de `pnpm db:migrar` y `pnpm db:semillas`:

```powershell
pnpm --filter @malibu/db semillas:dev
```

## ¿Dónde están las contraseñas?

Cada ejecución genera contraseñas **aleatorias** y las escribe en
`db/semillas/dev/credenciales.local.txt`, que está en `.gitignore`. Ninguna contraseña queda en el
repositorio (principio VI). Volver a ejecutar el script cambia todas las contraseñas.

Nunca se ejecuta en producción: allí los datos reales los entrega el cliente (S-08).
