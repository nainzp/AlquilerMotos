// Claves de los PDF del cierre en el almacenamiento privado (RF-045). Un PDF por versión de la
// liquidación: la reapertura genera los de la versión nueva y conserva los anteriores.
export const clavePdf = {
  cierre: (jornadaId: string, version: number) => `pdf/cierre/${jornadaId}/v${version}.pdf`,
  dueno: (jornadaId: string, version: number, duenoId: string) =>
    `pdf/duenos/${jornadaId}/v${version}/${duenoId}.pdf`,
};
