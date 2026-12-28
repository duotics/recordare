// La foto entera, quieta.
import { entera, figura } from './comun.js';

export default {
  montar(lienzo, [medio], ctx) {
    const fig = figura(medio, 'pr-completa');
    lienzo.append(fig);
    const acomodar = () => entera(fig, medio, ctx.marco());
    acomodar();
    return { visibles: () => [medio], acomodar };
  },
};
