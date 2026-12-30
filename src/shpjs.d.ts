declare module 'shpjs' {
  const shp: (buffer: ArrayBuffer) => Promise<unknown>;
  export default shp;
}
