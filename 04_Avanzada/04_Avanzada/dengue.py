"""
Dengue 2026 del mapa de calor de la DGE/CDC Perú, cruzado con las zonas censales.

Módulo sin dependencia de Streamlit. Lee los casos que se extrajeron del mapa
(https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/) y los asigna a la zona censal
en la que cae cada punto.

Archivos (carpeta data/):
  dengue_dge_2026.csv       ubigeo, distrito, tipo, lat, lon, casos
  dengue_dge_2026_meta.csv  ubigeo, distrito, notificados, georreferenciados, desde, hasta, corte, extraido, fuente

`tipo`:
  georreferenciado  caso ubicado con su dirección (el mapa lo llama «Puntos - Georreferenciado»).
                    `casos` = casos que coinciden en esa misma coordenada.
  referencial       caso sin dirección ubicable: el mapa usa la coordenada del centro poblado o del
                    establecimiento que notificó. NO sirve para asignar una zona censal.

Para actualizar los datos: extraer_dengue_dge.js (ver LEEME).
"""
from __future__ import annotations

from pathlib import Path

import geopandas as gpd
import pandas as pd

ARCHIVO = "dengue_dge_2026.csv"
ARCHIVO_META = "dengue_dge_2026_meta.csv"
GEO, REF = "georreferenciado", "referencial"


def _ruta(base: Path, nombre: str) -> Path:
    return Path(base) / "data" / nombre


def mtime(base: Path) -> float:
    """Fecha de modificación del CSV (0 si no existe); sirve para invalidar cachés."""
    p = _ruta(base, ARCHIVO)
    return p.stat().st_mtime if p.exists() else 0.0


def cargar(base: Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(puntos, meta). Lanza FileNotFoundError si falta el CSV de puntos."""
    pts = pd.read_csv(_ruta(base, ARCHIVO), dtype={"ubigeo": str})
    p_meta = _ruta(base, ARCHIVO_META)
    meta = pd.read_csv(p_meta, dtype={"ubigeo": str}) if p_meta.exists() else pd.DataFrame(columns=["ubigeo"])
    return pts, meta


def cruzar(pts: pd.DataFrame, zonas: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """
    Asigna a cada punto la zona censal que lo contiene (columnas ID_ZONA, COD y ubigeo_zona;
    vacías si el punto no cae en ninguna zona de `zonas`). Un punto exactamente en el borde
    de dos zonas se asigna a la primera.
    """
    g = gpd.GeoDataFrame(pts.copy(), geometry=gpd.points_from_xy(pts["lon"], pts["lat"]), crs=4326)
    z = zonas[["ID_ZONA", "COD", "UBIGEO", "geometry"]].rename(columns={"UBIGEO": "ubigeo_zona"})
    if zonas.crs is not None and zonas.crs != g.crs:
        g = g.to_crs(zonas.crs)
    j = gpd.sjoin(g, z, how="left", predicate="within")
    j = j[~j.index.duplicated(keep="first")].drop(columns="index_right")
    return j


def casos_por_zona(j: pd.DataFrame, ubigeo: str, tipo: str = GEO) -> pd.Series:
    """Casos por ID_ZONA de un distrito (solo puntos del distrito que caen en sus propias zonas)."""
    d = j[(j["ubigeo"] == ubigeo) & (j["tipo"] == tipo) & (j["ubigeo_zona"] == ubigeo)]
    return d.groupby("ID_ZONA")["casos"].sum()


def resumen(j: pd.DataFrame, ubigeo: str) -> dict:
    """Cifras del distrito para las métricas del tablero."""
    d = j[j["ubigeo"] == ubigeo]
    g, r = d[d["tipo"] == GEO], d[d["tipo"] == REF]
    en_zonas = g[g["ubigeo_zona"] == ubigeo]
    return {
        "georref": int(g["casos"].sum()),
        "georref_en_zonas": int(en_zonas["casos"].sum()),
        "georref_fuera": int(g["casos"].sum() - en_zonas["casos"].sum()),
        "referencial": int(r["casos"].sum()),
        "puntos_georref": int(len(g)),
        "casos_max_punto": int(g["casos"].max()) if len(g) else 0,
        "puntos_coinc_altas": int((g["casos"] >= 10).sum()),
    }


def color_escala(n: float, maximo: float) -> str:
    """Color de relleno según casos (escala de raíz cuadrada para que un valor alto no aplaste al resto)."""
    if not maximo or n <= 0:
        return "#84d0d4"
    f = (n / maximo) ** 0.5
    return ("#fee8c8", "#fdbb84", "#fc8d59", "#e34a33", "#b30000")[min(int(f * 5), 4)]
