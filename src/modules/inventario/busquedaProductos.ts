import { depositoDe, resolverDeposito } from './depositos';

export { coincideBusquedaProducto, textoBusquedaProducto, tokensBusquedaProducto } from './coincideProducto';
export type { ProductoBuscable } from './coincideProducto';

/** Ficha del producto en SU depósito. Antes el buscador global mandaba todo al
 *  Inventario General y una ficha de Mina parecía inexistente al abrirla. */
export function rutaDetalleProducto(p: { id: string; almacen?: string | null }): string {
  const deposito = resolverDeposito(depositoDe(p));
  return `${deposito.ruta}?detalle=${encodeURIComponent(p.id)}`;
}
