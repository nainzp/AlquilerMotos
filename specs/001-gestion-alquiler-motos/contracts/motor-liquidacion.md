# Contrato: motor de tarifas y liquidación (`packages/dominio`)

**Funcionalidad**: `001-gestion-alquiler-motos` | **Fecha**: 2026-12-07 | **Origen**: SRS sección 5 (RN-01 a RN-24), RNF-18

## 1. Principios

- **Puro**: sin E/S, sin reloj del sistema, sin acceso a base de datos ni a la red. Toda entrada llega como argumento, incluidos los parámetros (snapshot de la jornada, [data-model.md](../data-model.md) §6) y las horas.
- **Decimal exacto**: entradas y salidas monetarias como texto decimal o `Decimal` (`decimal.js`, `ROUND_HALF_UP`). R(x) redondea al peso entero con las mitades alejándose de cero; cada porcentaje se redondea en el orden de las fórmulas; el ingreso del dueño se obtiene por diferencia (RN-20).
- **Determinista**: la misma entrada produce la misma salida y la misma huella (`hash_calculo`, SHA-256 sobre JSON canónico RFC 8785, D-5).
- **Cobertura de ramas del 100 %** (RNF-18), con los vectores de la sección 4 como pruebas obligatorias.
- Lo usan la API (cálculo autoritativo, preliminar y definitivo) y la PWA (valor del servicio y exceso en vivo, también sin conexión).

## 2. Funciones

Firmas en TypeScript de referencia; los tipos exactos se definen al implementar.

```ts
// RN-01: valor contratado al vender
valorContratado(e: {
  plan: { minutos: number; valor: Monto };          // bloque de 15 o 60
  minutosAdicionales: number;                        // 0..480
  plan60?: { minutos: 60; valor: Monto };            // para tarifa.repite_bloque_60
  params: { valorMinuto: Monto; repiteBloque60: boolean };
}): { minutosContratados: number; valorPlan: Monto; valorAdicional: Monto;
      valorContratado: Monto; sugerirBloque60: boolean };

// RN-02: exceso al llegar (horas ya corregidas por desfase)
calcularExceso(e: {
  salidaEn: Instante; llegadaEn: Instante; minutosContratados: number;
  params: { valorMinuto: Monto; toleranciaMinutos: number; redondeo: 'arriba' };
}): { minutosReales: number; minutosExceso: number; valorExceso: Monto };

// RN-03 y RN-04
valorTotal(e: { valorPlan; valorAdicional; valorExceso; valorAjuste }): Monto;   // nunca < 0
saldo(e: { valorTotal: Monto; pagos: Monto[] }): Monto;

// RN-07: pago de la planillera. Con planillera.base = 'jornada' (30-dic-2026) los minutos son los del día
pagoPlanillera(e: { minutosFacturados: number; tramos: Tramo[];
  params: { valorHoraAdicional: Monto; redondeoHora: 'media_hora' | 'proporcional' | 'arriba' | 'abajo' } }): Monto;
repartirPlanillera(e: { pago: Monto; minutos: number[] }): Monto[];   // regla anterior a planillera.reparto

// RN-28 (31-dic-2026): reparto entre las motos que trabajaron, en el orden de la lista; suma = total
repartirEnMultiplos(e: { total: Monto; multiplo: Monto; activas: boolean[] }): Monto[];
almuerzosPorMoto(e: { valorPorMotorista: Monto; motoristas: number; activas: boolean[] }): Monto[];
aplicarAjuste(e: { propuestos: Monto[]; ajustes: (Monto | null)[]; activas: boolean[] }):
  { total: Monto; valores: Monto[]; propuestos: Monto[]; estado: 'propuesto' | 'ajustado' | 'vencido' };

// RF-072: minutos de uso de cada moto cuando hubo cambios en el agua; suman los minutos reales
minutosPorMoto(e: { salidaEn: Instante; finEn: Instante; motoId: string;
  cambios: { anteriorId: string; en: Instante }[] }): { motoId: string; minutos: number }[];

// RN-05, RN-06, RN-08, RN-09, RN-11, RN-22: una moto en la jornada
liquidarMoto(e: {
  servicios: { valorTotal: Monto; minutosContratados: number; minutosExceso: number;
               motoristaId: string | null }[];      // solo no anulados
  galones: Decimal;                                  // tanqueos aprobados y no anulados
  otrosPlaya: Monto; almuerzo: Monto;
  params: { pctEmpresa: Pct; pctMotorista: Pct; pctMantenimiento: Pct;
            precioFijoGalon: Monto; baseNegativa: 'cargo_dueno'; /* + planillera */ };
}): {
  servicios: number; minutosFacturados: number; valorVenta: Monto; pctEmpresa: Pct;
  ingresoEmpresa: Monto; neto: Monto; galones: Decimal; gasolina: Monto;
  otrosPlaya: Monto; planillera: Monto; almuerzo: Monto; baseCalculo: MontoSigno;
  motorista: Monto; mantenimiento: Monto; motoristaNeto: Monto; ingresoDueno: MontoSigno;
  porMotorista: { motoristaId: string; ventas: Monto; motorista: Monto;
                  mantenimiento: Monto; motoristaNeto: Monto }[];
  dueno_retenido: boolean;                           // RN-22
};

// RN-10
liquidarDron(e: { valorProducido: Monto; pctEmpresa: Pct }): { empresa: Monto; operador: Monto };

// RN-12
diferenciaGasolina(e: { sumaGasolinaMotos: Monto; galonesTotales: Decimal;
  precioRealGalon: Monto }): { costoReal: Monto; diferencia: MontoSigno };

// RN-15, RN-23, RN-24: la jornada completa
liquidarJornada(e: { motos: EntradaMoto[]; drones: EntradaDron[]; precioRealGalon: Monto;
  motoristasDelDia: string[];                            // entre quiénes se divide la bolsa (RN-11)
  ahorros: { motoristaId: string; valor: Monto }[]; snapshot: Snapshot }): {
  comisionSinRepartir: Monto;                            // > 0 si hay comisión y nadie a quien pagarla
  porMoto: SalidaMoto[]; motoristas: FilaMotorista[];   // tabla de F-1: comisión, mantenimiento, neto, ahorro, transferencia
  beneficiarios: LineaBeneficiario[];                    // suma = Σ V + Σ D
  resumenFinal: ResumenFinal; hashCalculo: string;
};

// RN-19: reliquidación
deltaBeneficiarios(anterior: LineaBeneficiario[], nueva: LineaBeneficiario[]): LineaBeneficiario[];

// Invariantes verificables (también las comprueba la base con CHECK)
verificarIdentidad(m: SalidaMoto): boolean;   // V = EMPRESA + G + O + PL + A + MOTORISTA + DUENO
```

### Invariantes que el motor garantiza

1. Por moto: `V = EMPRESA + G + O + PL + A + MOTORISTA + DUENO` (RN-09) y `MOTORISTA = MOTOR_NETO + MANTENIM.`.
2. Si `BASE < 0`: `MOTORISTA = 0`, `MANTENIM. = 0`, `DUENO = BASE` y la línea del dueño queda retenida (RN-22).
3. Con `motorista.reparto = 'partes_iguales'`: la comisión y el mantenimiento de todas las motos se dividen en pesos enteros entre `motoristasDelDia`; los pesos que sobran van a los primeros; `Σ MOTORISTA_k = Σ MOTORISTA(m)` y `Σ MANTENIM._k = Σ MANTENIM.(m)`; `porMotorista` de cada moto va vacío. Sin el parámetro o con `por_servicio`, varios motoristas en una moto: `MOTORISTA_k = R(MOTORISTA × V_k / V)` y el residuo de redondeo va al de mayor `V_k` (RN-11); `Σ MOTORISTA_k = MOTORISTA`.
4. Beneficiarios: `Σ líneas = Σ V + Σ D` (RN-23); `diferencia_gasolina + costos_operacion = Σ (G + O + A)`; `motorista + ahorro_motorista + fondo_mantenimiento = Σ MOTORISTA`. Con `motorista.retiene_ahorro` (P-L), el ahorro sale de la línea del motorista y va a una línea `ahorro_motorista` que no se transfiere; sin retención, no genera línea (RN-24).
5. Reliquidación: `Σ deltas = Σ V(N+1) + Σ D(N+1) − (Σ V(N) + Σ D(N))`; con las mismas ventas, `Σ deltas = 0`.

## 3. Errores

El motor no lanza excepciones por reglas de negocio de la operación (eso lo valida la API); solo por entradas imposibles: minutos negativos, llegada no posterior a la salida, porcentajes fuera de 0 a 100, tramos con huecos o solapes y, con retención, un ahorro mayor que el pago neto del motorista (no hay de dónde descontarlo; la API lo rechaza antes, RF-064). Error `EntradaInvalida` con el campo.

## 4. Vectores de prueba obligatorios

Valores tomados del SRS (sección 5.8 y casos CP). Todos con los parámetros iniciales salvo que se indique.

| Id | Entrada | Salida esperada |
|---|---|---|
| CP-01 | Un servicio de 60 min ($400.000); G dada = $30.000; O $10.000; PL $35.000 (60 min); A $15.000 | Empresa $80.000; neto $320.000; base $230.000; motorista $46.000; mantenimiento $4.600; neto motorista $41.400; dueño $184.000; identidad verdadera |
| CP-02 | Ejemplo 2: servicios $400.000 (60/60), $120.000 (15/15), $152.000 (15 + 4 de exceso); 8 galones; O $10.000; A $15.000; PR $16.500 | V $672.000; minutos 94; empresa $134.400; neto $537.600; G $140.000; PL $35.000; base $337.600; motorista $67.520; mantenimiento $6.752; neto motorista $60.768; dueño $270.080; diferencia de gasolina $8.000 |
| CP-37 | Día de 270 minutos (90, 90, 45 y 45) con `planillera.base = 'jornada'`, hora proporcional y sin `planillera.reparto` | Pago $57.500; motos $19.167, $19.167, $9.583 y $9.583 |
| CP-43 | Planilla del 15 de diciembre: 270 minutos en cuatro motos, `media_hora`, `iguales_por_moto`, `uno_por_moto` | Planillera $15.000, $15.000, $15.000 y $12.500; motoristas $279.600; dueños $1.118.400 |
| CP-44 | Planilla del 27 de diciembre: 225 minutos en cuatro motos, mismas reglas | Planillera $15.000, $15.000, $10.000 y $10.000; motoristas $227.000; dueños $908.000 |
| CP-03 (regla anterior, `por_moto`) | `pagoPlanillera` con 0, 1, 180, 181, 240, 241, 300, 301 minutos | $0; $35.000; $35.000; $50.000; $50.000; $65.000; $65.000; $80.000 |
| CP-03b | Igual con `redondeoHora = 'abajo'`: 241, 300, 301 | $50.000; $65.000; $65.000 |
| CP-04 | Plan de 15 min; llegada a 15:00, 15:01, 19:10 y 14:59 tras la salida | Exceso 0, 1, 5 y 0 min → $0, $8.000, $40.000 y $0 |
| CP-05 | Un servicio de 15 min ($120.000); 5 galones ($87.500); O $20.000; PL $35.000; A $0 | Empresa $24.000; neto $96.000; base −$46.500; motorista $0; mantenimiento $0; dueño −$46.500 retenido; identidad verdadera |
| CP-23 | `valorContratado`: 15; 15 + 15; 60; 60 + 30; 60 + 60; 15 + 40. `calcularExceso`: plan de 15 que regresa a los 60 min | $120.000; $240.000; $400.000; $640.000; $880.000 con `repiteBloque60 = false` y $800.000 con `true`, el valor vigente (P-I); $440.000 con `sugerirBloque60 = true`; exceso 45 → total $480.000 |
| RF-011 | 90 min contratados ($640.000) que regresan a los 92 min 30 s | Exceso 3 min; total $664.000 |
| Ej. 3 | `liquidarJornada` del ejemplo 2 más un dron de $300.000 | Beneficiarios: empresa $194.400; diferencia de gasolina $8.000; costos de operación $157.000; dueño de ESCORPION II $270.080; motorista $60.768; fondo de ESCORPION II $6.752; planillera $35.000; operador del dron $240.000; suma $972.000 |
| CP-18 | Reliquidación del ejemplo 2 con un tanqueo corregido de 6 a 5 galones (7 galones en total), PR $16.500 | Deltas: motorista neto +$3.150; fondo +$350; dueño +$14.000; costos de operación −$16.500; diferencia de gasolina −$1.000; suma $0 |
| CP-20 | `liquidarDron` con $300.000 al 20 % | Empresa $60.000; operador $240.000 |
| CP-25 | Ejemplo 3 con ahorro voluntario de $10.000 del motorista (retención, P-L) | Línea del motorista $50.768; línea `ahorro_motorista` $10.000; «Ahorro empleados» $10.000; transferencia en la tabla $50.768; suma de líneas $972.000. Sin retención: línea del motorista $60.768 y sin línea de ahorro |
| P-N | Ahorro de $60.769 con neto de $60.768, o ahorro de quien no manejó en el día | `EntradaInvalida` |
| CP-29 | Ejemplo 2 con dos motoristas en la lista | Cada uno: comisión $33.760, mantenimiento $3.376, neto $30.384 |
| RN-11 (`por_servicio`) | Una moto con dos motoristas cuyas ventas producen un residuo de $1 al repartir | La suma de las partes es igual al motorista de la moto; el residuo va al de mayor venta |
| RF-002 | Moto con porcentaje propio del 25 % | Empresa al 25 % para esa moto y al global para las demás |
