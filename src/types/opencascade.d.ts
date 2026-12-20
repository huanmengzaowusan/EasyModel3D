declare module 'opencascade.js/dist/opencascade.wasm.js' {
  import type { OcctFactory } from '../engines/kernel/occt/occtTypes';

  const factory: OcctFactory;
  export default factory;
}
