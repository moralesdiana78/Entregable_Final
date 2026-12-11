// ---------- Datos y utilidades ----------
let reportes = [];          // reportes de ejemplo (JSON) + reportes guardados del usuario
const CLAVE = "aguaclara_reportes";
const colorNivel = { alto: "bg-danger", medio: "bg-warning", bajo: "bg-success" };

// Evita que el texto escrito por la usuaria se interprete como HTML
function esc(t) {
  return String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- Fotografías ----------
// Reduce la imagen (máx. 800 px) y la convierte a texto JPEG para poder guardarla
let fotoDatos = "";
function reducirImagen(archivo) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 800 / Math.max(img.width, img.height));
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.round(img.width * escala);
      lienzo.height = Math.round(img.height * escala);
      lienzo.getContext("2d").drawImage(img, 0, 0, lienzo.width, lienzo.height);
      URL.revokeObjectURL(url);
      resolver(lienzo.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error("imagen no válida")); };
    img.src = url;
  });
}

document.getElementById("foto").addEventListener("change", async e => {
  const vista = document.getElementById("vistaFoto"), error = document.getElementById("errorFoto");
  fotoDatos = ""; vista.classList.add("d-none"); error.classList.add("d-none");
  const archivo = e.target.files[0];
  if (!archivo) return;
  try {
    fotoDatos = await reducirImagen(archivo);
    vista.src = fotoDatos; vista.classList.remove("d-none");
  } catch (err) { error.classList.remove("d-none"); }
});

// ---------- Almacenamiento (localStorage) ----------
function leerGuardados() {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE) || "[]");
    return Array.isArray(lista) ? lista.filter(r => r && etiquetas[r.nivel] && isFinite(r.lat) && isFinite(r.lng)) : [];
  } catch (e) { return []; }
}
function guardarReporte(r) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify([...leerGuardados(), r]));
    return true;
  } catch (e) { console.warn("No se pudo guardar el reporte.", e); return false; }
}
const etiquetas = { alto: ["Nivel alto", "text-bg-danger"], medio: ["Nivel medio", "text-bg-warning"], bajo: ["Nivel bajo", "text-bg-success"] };
const meses = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

function formatoFecha(iso) {
  const [a, m, d] = iso.split("-");
  return `${d} ${meses[Number(m) - 1]} ${a}`;
}

// ---------- Navegación entre pantallas ----------
function mostrarVista(id) {
  document.querySelectorAll(".vista").forEach(v => v.classList.toggle("d-none", v.id !== id));
  window.scrollTo(0, 0);
  if (id === "mapa" || id === "reportar") { iniciarSelector(); refrescarMapas(); }
}

document.querySelectorAll("[data-vista]").forEach(enlace => {
  enlace.addEventListener("click", e => {
    e.preventDefault();
    mostrarVista(enlace.dataset.vista);
    const menu = document.getElementById("menu");           // cierra el menú en celular
    if (menu.classList.contains("show")) bootstrap.Collapse.getOrCreateInstance(menu).hide();
  });
});

// ---------- Mapa real (Leaflet + OpenStreetMap) ----------
let mapa = null, capaPuntos = null;
const ATRIBUCION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const CENTRO_MX = [23.6, -102.5];

function crearMapa(id, centro, zoom) {
  const m = L.map(id).setView(centro, zoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: ATRIBUCION }).addTo(m);
  return m;
}

function iniciarMapa() {
  if (typeof L === "undefined") {   // Leaflet no cargó (sin internet)
    document.getElementById("mapaReal").innerHTML = '<p class="p-3 small text-secondary">No se pudo cargar el mapa. Revisa tu conexión.</p>';
    return;
  }
  mapa = crearMapa("mapaReal", CENTRO_MX, 5);
  capaPuntos = L.layerGroup().addTo(mapa);
}

function dibujarMarcadores(lista, ajustar) {
  if (!mapa) return;
  capaPuntos.clearLayers();
  lista.forEach(r => {
    const icono = L.divIcon({ className: "", html: `<span class="pin ${colorNivel[r.nivel]}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11] });
    L.marker([r.lat, r.lng], { icon: icono, title: `${r.lugar} (${etiquetas[r.nivel][0]})`, alt: r.lugar })
      .on("click", () => abrirFicha(r.id)).addTo(capaPuntos);
  });
  if (ajustar && lista.length) mapa.fitBounds(lista.map(r => [r.lat, r.lng]), { padding: [40, 40], maxZoom: 11 });
}

// Leaflet calcula mal el tamaño si el mapa estaba oculto (d-none)
function refrescarMapas() {
  setTimeout(() => { if (mapa) mapa.invalidateSize(); if (mapaSel) mapaSel.invalidateSize(); }, 50);
}

// ---------- Lista de reportes (desde JSON) ----------
async function cargarReportes() {
  try {
    const respuesta = await fetch("data/reportes.json");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    reportes = await respuesta.json();
  } catch (error) {
    console.warn("No se pudo cargar reportes.json; se usan solo los reportes guardados.", error);
  }
  reportes = [...reportes, ...leerGuardados()];
  mostrarTarjetas(reportes);
  dibujarMarcadores(reportes, false);
}

function mostrarTarjetas(lista) {
  const contenedor = document.getElementById("listaReportes");
  if (!lista.length) { contenedor.innerHTML = '<p class="small text-secondary">No hay reportes con ese nombre.</p>'; return; }
  contenedor.innerHTML = lista.map(r => `
    <div class="card tarjeta shadow-sm tarjeta-reporte" role="button" tabindex="0" data-id="${r.id}">
      <div class="card-body d-flex justify-content-between align-items-start">
        <div><strong>${esc(r.lugar)}</strong><br>
          <span class="small text-secondary">${esc(r.tipo)} · ${formatoFecha(r.fecha)}</span></div>
        <span class="badge ${etiquetas[r.nivel][1]}">${etiquetas[r.nivel][0]}</span>
      </div>
    </div>`).join("");
}

// ---------- Clima del punto (API RESTful Open-Meteo) ----------
const URL_CLIMA = "https://api.open-meteo.com/v1/forecast";
let peticionClima = null;   // permite cancelar la consulta anterior

// Traduce el código meteorológico (WMO) a texto
function describirClima(codigo) {
  if (codigo === 0) return "Despejado";
  if (codigo <= 3) return "Parcialmente nublado o nublado";
  if (codigo === 45 || codigo === 48) return "Niebla";
  if (codigo >= 51 && codigo <= 57) return "Llovizna";
  if (codigo >= 61 && codigo <= 67) return "Lluvia";
  if (codigo >= 71 && codigo <= 77) return "Nieve";
  if (codigo >= 80 && codigo <= 82) return "Chubascos";
  if (codigo === 85 || codigo === 86) return "Chubascos de nieve";
  if (codigo >= 95) return "Tormenta eléctrica";
  return "Sin descripción";
}

async function cargarClima(lat, lng) {
  const salida = document.getElementById("fichaClima");
  if (peticionClima) peticionClima.abort();
  const control = new AbortController();
  peticionClima = control;
  const limite = setTimeout(() => control.abort(), 10000);   // máximo 10 segundos
  salida.textContent = "Consultando el clima…";

  const parametros = new URLSearchParams({
    latitude: lat,
    longitude: lng,
    current: "temperature_2m,weather_code",
    daily: "precipitation_sum",
    past_days: 7,
    forecast_days: 1,
    timezone: "auto"
  });

  try {
    const respuesta = await fetch(`${URL_CLIMA}?${parametros}`, { signal: control.signal });
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();

    // Los primeros 7 valores son los días anteriores; el octavo es hoy
    const dias = datos.daily.precipitation_sum.slice(0, 7);
    if (dias.length !== 7 || dias.some(mm => mm === null)) throw new Error("Datos de lluvia incompletos");
    const lluvia = dias.reduce((total, mm) => total + mm, 0);

    if (peticionClima !== control) return;   // ya se abrió otro punto
    const { temperature_2m, weather_code } = datos.current;
    salida.textContent = `${describirClima(weather_code)} · ${temperature_2m} °C · ` +
      `Lluvia en los 7 días anteriores: ${lluvia.toFixed(1)} mm`;
  } catch (error) {
    if (peticionClima !== control) return;
    console.warn("No se pudo consultar Open-Meteo.", error);
    salida.textContent = "No se pudo cargar el clima. Revisa tu conexión y vuelve a abrir la ficha.";
  } finally {
    clearTimeout(limite);
  }
}

// ---------- Ficha del punto (modal) ----------
function abrirFicha(id) {
  const r = reportes.find(x => x.id === Number(id));
  if (!r) return;
  document.getElementById("fichaTitulo").textContent = r.lugar;
  const nivel = document.getElementById("fichaNivel");
  nivel.textContent = etiquetas[r.nivel][0];
  nivel.className = `badge ms-2 ${etiquetas[r.nivel][1]}`;
  document.getElementById("fichaTipo").textContent = r.tipo;
  document.getElementById("fichaFecha").textContent = formatoFecha(r.fecha);
  document.getElementById("fichaDescripcion").textContent = r.descripcion;
  const foto = document.getElementById("fichaFoto"), textoFoto = document.getElementById("fichaFotoTexto");
  // Solo se aceptan imágenes JPEG guardadas por la app o rutas locales del proyecto (p. ej. img/lerma.jpg)
  const fotoValida = typeof r.foto === "string" && (r.foto.startsWith("data:image/jpeg;base64,") || /^img\/[\w.-]+$/.test(r.foto));
  foto.classList.toggle("d-none", !fotoValida); textoFoto.classList.toggle("d-none", fotoValida);
  if (fotoValida) { foto.src = r.foto; foto.alt = `Fotografía de ${r.lugar}`; } else { foto.removeAttribute("src"); }
  document.getElementById("fichaRuta").href = `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;
  cargarClima(r.lat, r.lng);
  bootstrap.Modal.getOrCreateInstance(document.getElementById("modalFicha")).show();
}

// Clic (o Enter) en tarjetas y marcadores
document.addEventListener("click", e => {
  const el = e.target.closest(".tarjeta-reporte, .marcador");
  if (el) abrirFicha(el.dataset.id);
});
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.classList.contains("tarjeta-reporte")) abrirFicha(e.target.dataset.id);
});

// ---------- Buscador (filtra por nombre del lugar) ----------
document.getElementById("formBuscador").addEventListener("submit", e => {
  e.preventDefault();
  const texto = document.getElementById("buscador").value.trim().toLowerCase();
  const filtrados = reportes.filter(r => r.lugar.toLowerCase().includes(texto));
  mostrarTarjetas(filtrados);
  dibujarMarcadores(filtrados, true);
});

// ---------- Selector de ubicación del formulario ----------
let mapaSel = null, pinSel = null;

function ponerPunto(lat, lng) {
  document.getElementById("lat").value = lat;
  document.getElementById("lng").value = lng;
  document.getElementById("textoCoord").textContent = `Punto marcado: ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  document.getElementById("errorCoord").classList.add("d-none");
  if (pinSel) pinSel.setLatLng([lat, lng]); else pinSel = L.marker([lat, lng]).addTo(mapaSel);
}

function iniciarSelector() {
  if (mapaSel || typeof L === "undefined") return;
  mapaSel = crearMapa("mapaSelector", CENTRO_MX, 5);
  mapaSel.on("click", e => ponerPunto(e.latlng.lat, e.latlng.lng));
}

document.getElementById("btnMiUbicacion").addEventListener("click", () => {
  const texto = document.getElementById("textoCoord");
  if (!navigator.geolocation || !mapaSel) { texto.textContent = "Tu navegador no permite obtener la ubicación. Toca el mapa."; return; }
  texto.textContent = "Buscando tu ubicación…";
  navigator.geolocation.getCurrentPosition(
    pos => { ponerPunto(pos.coords.latitude, pos.coords.longitude); mapaSel.setView([pos.coords.latitude, pos.coords.longitude], 14); },
    () => { texto.textContent = "No se pudo obtener tu ubicación. Toca el mapa para marcarla."; }
  );
});

// ---------- Validación y guardado del formulario ----------
function validarFormulario() {
  const campos = document.querySelectorAll("#formReporte [required]");
  let valido = true;
  campos.forEach(c => {
    const vacio = !c.value.trim();
    c.classList.toggle("is-invalid", vacio);
    if (vacio) valido = false;
  });
  const sinPunto = !document.getElementById("lat").value;
  document.getElementById("errorCoord").classList.toggle("d-none", !sinPunto);
  return valido && !sinPunto;
}

document.getElementById("formReporte").addEventListener("submit", e => {
  e.preventDefault();
  const aviso = document.getElementById("confirmacion");
  aviso.classList.remove("alert-danger"); aviso.classList.add("alert-success");
  if (!validarFormulario()) { aviso.classList.add("d-none"); return; }
  const nuevo = {
    id: Date.now(),
    lugar: document.getElementById("ubicacion").value.trim(),
    tipo: document.getElementById("tipo").value,
    fecha: document.getElementById("fecha").value,
    nivel: document.getElementById("nivel").value,
    descripcion: document.getElementById("descripcion").value.trim(),
    lat: Number(document.getElementById("lat").value),
    lng: Number(document.getElementById("lng").value)
  };
  if (fotoDatos) nuevo.foto = fotoDatos;
  if (guardarReporte(nuevo)) {
    reportes.push(nuevo);
    mostrarTarjetas(reportes);
    dibujarMarcadores(reportes, false);
    aviso.textContent = "Tu reporte fue enviado y guardado en este navegador. ¡Gracias por cuidar el agua!";
    e.target.reset();
    fotoDatos = ""; document.getElementById("vistaFoto").classList.add("d-none");
    document.getElementById("lat").value = ""; document.getElementById("lng").value = "";
    document.getElementById("textoCoord").textContent = "Toca el mapa para marcar el lugar.";
    if (pinSel) { pinSel.remove(); pinSel = null; }
  } else {
    aviso.textContent = "No se pudo guardar el reporte en este navegador (puede que la foto sea muy pesada). Intenta sin foto o con otra imagen.";
    aviso.classList.replace("alert-success", "alert-danger");
  }
  aviso.classList.remove("d-none");
});

document.getElementById("btnBorrar").addEventListener("click", () => {
  if (!confirm("¿Borrar los reportes que guardaste en este navegador?")) return;
  try { localStorage.removeItem(CLAVE); } catch (e) {}
  reportes = reportes.filter(r => r.id < 1000);   // quedan solo los de ejemplo
  mostrarTarjetas(reportes);
  dibujarMarcadores(reportes, false);
});

iniciarMapa();
cargarReportes();

