// ---------- Datos y utilidades ----------
let reportes = [];
const etiquetas = { alto: ["Nivel alto", "text-bg-danger"], medio: ["Nivel medio", "text-bg-warning"], bajo: ["Nivel bajo", "text-bg-success"] };
const meses = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

// Códigos de clima de Open-Meteo (WMO) traducidos al español
const descripcionClima = {
  0: "Despejado", 1: "Mayormente despejado", 2: "Parcialmente nublado", 3: "Nublado",
  45: "Niebla", 48: "Niebla con escarcha",
  51: "Llovizna ligera", 53: "Llovizna", 55: "Llovizna intensa",
  61: "Lluvia ligera", 63: "Lluvia", 65: "Lluvia fuerte",
  80: "Chubascos ligeros", 81: "Chubascos", 82: "Chubascos fuertes",
  95: "Tormenta", 96: "Tormenta con granizo", 99: "Tormenta con granizo fuerte"
};

function formatoFecha(iso) {
  const [a, m, d] = iso.split("-");
  return `${d} ${meses[Number(m) - 1]} ${a}`;
}

// ---------- Navegación entre pantallas ----------
function mostrarVista(id) {
  document.querySelectorAll(".vista").forEach(v => v.classList.toggle("d-none", v.id !== id));
  window.scrollTo(0, 0);
}

document.querySelectorAll("[data-vista]").forEach(enlace => {
  enlace.addEventListener("click", e => {
    e.preventDefault();
    mostrarVista(enlace.dataset.vista);
    const menu = document.getElementById("menu");           // cierra el menú en celular
    if (menu.classList.contains("show")) bootstrap.Collapse.getOrCreateInstance(menu).hide();
  });
});

// ---------- Lista de reportes (desde JSON) ----------
async function cargarReportes() {
  try {
    const respuesta = await fetch("data/reportes.json");
    reportes = await respuesta.json();
    mostrarTarjetas(reportes);
  } catch (error) {
    console.warn("No se pudo cargar reportes.json; se usan las tarjetas estáticas del HTML.", error);
  }
}

function mostrarTarjetas(lista) {
  const contenedor = document.getElementById("listaReportes");
  if (lista.length === 0) {
    contenedor.innerHTML = '<p class="small text-secondary">No hay reportes que coincidan con tu búsqueda.</p>';
    return;
  }
  contenedor.innerHTML = lista.map(r => `
    <div class="card tarjeta shadow-sm tarjeta-reporte" role="button" tabindex="0" data-id="${r.id}">
      <div class="card-body d-flex justify-content-between align-items-start">
        <div><strong>${r.lugar}</strong><br>
          <span class="small text-secondary">${r.tipo} · ${formatoFecha(r.fecha)}</span></div>
        <span class="badge ${etiquetas[r.nivel][1]}">${etiquetas[r.nivel][0]}</span>
      </div>
    </div>`).join("");
}

// ---------- API RESTful: Open-Meteo (clima del punto) ----------
let consultaActual = 0;   // evita mostrar datos de un punto anterior si el usuario abre otra ficha rápido

async function cargarClima(lat, lng) {
  const caja = document.getElementById("fichaClima");
  const numeroConsulta = ++consultaActual;
  caja.textContent = "Consultando clima...";

  const url = "https://api.open-meteo.com/v1/forecast"
    + `?latitude=${lat}&longitude=${lng}`
    + "&current=temperature_2m,weather_code"
    + "&daily=precipitation_sum&past_days=7&forecast_days=1"
    + "&timezone=auto";

  try {
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error(`Error HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    if (numeroConsulta !== consultaActual) return;           // llegó tarde: se descarta

    const temperatura = Math.round(datos.current.temperature_2m);
    const estado = descripcionClima[datos.current.weather_code] || "Sin descripción";
    const lluvia = datos.daily.precipitation_sum.reduce((suma, mm) => suma + (mm || 0), 0);

    caja.innerHTML = `${estado}, <strong>${temperatura} °C</strong><br>`
      + `Lluvia acumulada (últimos 7 días): <strong>${lluvia.toFixed(1)} mm</strong>`;
  } catch (error) {
    console.warn("No se pudo consultar Open-Meteo.", error);
    if (numeroConsulta === consultaActual) {
      caja.textContent = "No se pudo obtener el clima en este momento. Intenta de nuevo más tarde.";
    }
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
  document.getElementById("fichaRuta").href = `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;
  cargarClima(r.lat, r.lng);                                  // consulta a la API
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
  mostrarTarjetas(reportes.filter(r => r.lugar.toLowerCase().includes(texto)));
});

// ---------- Validación del formulario ----------
function validarFormulario() {
  const campos = document.querySelectorAll("#formReporte [required]");
  let valido = true;
  campos.forEach(c => {
    const vacio = !c.value.trim();
    c.classList.toggle("is-invalid", vacio);
    if (vacio) valido = false;
  });
  return valido;
}

document.getElementById("formReporte").addEventListener("submit", e => {
  e.preventDefault();
  const aviso = document.getElementById("confirmacion");
  if (validarFormulario()) {
    aviso.classList.remove("d-none");
    e.target.reset();
  } else {
    aviso.classList.add("d-none");
  }
});

cargarReportes();