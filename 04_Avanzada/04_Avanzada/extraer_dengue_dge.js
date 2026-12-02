/*
 * Extrae los casos de dengue del Mapa de calor de la DGE/CDC Perú para los distritos del proyecto
 * y descarga dos archivos listos para la carpeta data/ del dashboard:
 *     dengue_dge_2026.csv       (puntos)
 *     dengue_dge_2026_meta.csv  (totales, período y fecha de corte)
 *
 * CÓMO USARLO
 *  1. Abre https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/ en Chrome o Edge.
 *  2. En «Periodo de interés» pon la fecha de inicio en 2026-07-01 (es la mínima que permite el mapa;
 *     haz clic en el campo, toca el mes del calendario y elige el día 1). Deja la fecha final como está.
 *  3. Abre la consola (F12 > Console), pega TODO este archivo y presiona Enter.
 *     Si el navegador pide «allow pasting», escríbelo y vuelve a pegar.
 *  4. Espera ~1 minuto (recorre los 3 distritos solo). Se descargan los dos CSV.
 *  5. Copia los dos archivos a 05_Intervention\04_Avanzada\data\ y recarga el dashboard.
 *
 * El mapa de la DGE limita las sesiones simultáneas: si aparece «Too Many Users», espera unos minutos.
 * Si cambian los nombres de la página (ids fdepa, fprov, fdist, fdate, run, capas del mapa), hay que ajustar este script.
 */
async function extraerDengueDGE({ dry = false } = {}) {
  const DISTRITOS = [
    { ubigeo: "150103", nombre: "Ate", dep: "LIMA", prov: "LIMA", dist: "ATE" },
    { ubigeo: "150132", nombre: "San Juan de Lurigancho", dep: "LIMA", prov: "LIMA", dist: "SAN JUAN DE LURIGANCHO" },
    { ubigeo: "130102", nombre: "El Porvenir", dep: "LA LIBERTAD", prov: "TRUJILLO", dist: "EL PORVENIR" },
  ];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const sel = (id, v) => $(id)[0].selectize.setValue(v);
  const panel = () => document.querySelector("#mapa").parentElement.innerText;
  const grupos = { "Puntos - Georreferenciado": "georreferenciado", "Puntos - Referencial³": "referencial" };

  const fechas = [...document.querySelectorAll("#fdate input")].map((i) => i.value);
  if (fechas[0] !== "2026-07-01") console.warn("La fecha de inicio es " + fechas[0] + ", no 2026-07-01.");

  function leerPuntos() {
    const lm = HTMLWidgets.find("#mapa").getMap().layerManager;
    const acc = new Map();
    const visita = (l, tipo) => {
      if (l.getLayers) return l.getLayers().forEach((x) => visita(x, tipo));
      if (!l.getLatLng) return;
      const m = /Coincidencias:\s*(\d+)/.exec(l._tooltip ? String(l._tooltip._content) : "");
      const n = m ? +m[1] : 1;
      const k = tipo + "," + l.getLatLng().lat.toFixed(6) + "," + l.getLatLng().lng.toFixed(6);
      acc.set(k, (acc.get(k) || 0) + n);
    };
    for (const g in grupos) Object.values(lm._byGroup[g] || {}).forEach((v) => visita(v, grupos[g]));
    return acc;
  }

  const puntos = ["ubigeo,distrito,tipo,lat,lon,casos"];
  const meta = ["ubigeo,distrito,notificados,georreferenciados,desde,hasta,corte,extraido,fuente"];
  let previo = "";
  for (const d of DISTRITOS) {
    sel("#fdepa", d.dep); await sleep(2500);
    sel("#fprov", d.prov); await sleep(2500);
    sel("#fdist", d.dist); await sleep(1500);
    document.getElementById("run").click();
    let t = 0;
    while (t < 40000) {                       // espera a que el panel muestre el resultado nuevo
      await sleep(1000); t += 1000;
      const p = panel();
      if (t >= 4000 && /notificados:\s*\d+/.test(p) && p !== previo) break;
    }
    const p = panel(); previo = p;
    const notif = (/notificados:\s*(\d+)/.exec(p) || [])[1];
    const geo = (/georrefenciadas:\s*(\d+)/.exec(p) || [])[1];
    const pts = leerPuntos();
    pts.forEach((n, k) => { const [tipo, lat, lon] = k.split(","); puntos.push([d.ubigeo, d.nombre, tipo, lat, lon, n].join(",")); });
    const corte = (document.body.innerText.match(/\d{2}-\d{2}-\d{4}\s*\(SE\s*\d+\)/) || [""])[0];
    const hoy = new Date().toISOString().slice(0, 10);
    const hasta = [...document.querySelectorAll("#fdate input")][1].value;
    meta.push([d.ubigeo, d.nombre, notif, geo, fechas[0], hasta, corte, hoy,
      '"DGE/CDC Perú · Mapa de calor de dengue (casos autóctonos confirmados y probables)"'].join(","));
    console.log(d.nombre, "notificados", notif, "georreferenciados", geo, "puntos", pts.size);
  }
  const csv1 = puntos.join("\n"), csv2 = meta.join("\n");
  if (dry) return { filas: puntos.length - 1, csv1_inicio: csv1.slice(0, 200), meta: csv2 };
  const bajar = (nombre, txt) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  };
  bajar("dengue_dge_2026.csv", csv1);
  await sleep(800);
  bajar("dengue_dge_2026_meta.csv", csv2);
  console.log("Listo: copia los dos archivos descargados a la carpeta data/ del dashboard.");
}
if (!window.__DRY) extraerDengueDGE();
