// src/pages/InformeAnual.jsx
import React, { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../lib/AuthContext";
import { procesarEmpleado } from "./InformePDF";

const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

function minsATexto(m) {
  if (!m || m <= 0) return "0h 00m";
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

export default function InformeAnual() {
  const { perfil } = useAuth();
  const esRRHH = perfil?.rol === "rrhh";
  const miEmpresaId = perfil?.empresaId;

  const anyoActual = new Date().getFullYear();
  const ANYOS = Array.from({ length: 5 }, (_, i) => anyoActual - i);

  const [empresas,  setEmpresas]  = useState([]);
  const [empleados, setEmpleados] = useState([]);
  const [empresa,   setEmpresa]   = useState("");
  const [empleado,  setEmpleado]  = useState("");
  const [anyo,      setAnyo]      = useState(anyoActual);
  const [informe,   setInforme]   = useState(null);
  const [cargando,  setCargando]  = useState(false);
  const [error,     setError]     = useState("");

  useEffect(() => { cargarBase(); }, [perfil]);

  const cargarBase = async () => {
    if (!perfil) return;
    const [eSnap, uSnap] = await Promise.all([
      getDocs(collection(db, "empresas")),
      esRRHH
        ? getDocs(query(collection(db, "usuarios"), where("empresaId", "==", miEmpresaId)))
        : getDocs(collection(db, "usuarios")),
    ]);
    const todas = eSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    setEmpresas(esRRHH ? todas.filter(e => e.id === miEmpresaId) : todas);
    setEmpleados(
      uSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(u => u.rol === "empleado" || u.rol === "rrhh")
        .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""))
    );
    if (esRRHH) setEmpresa(miEmpresaId);
  };

  const empsFiltrados = empresa ? empleados.filter(e => e.empresaId === empresa) : empleados;

  const generar = async () => {
    if (!empleado) return;
    setCargando(true); setInforme(null); setError("");
    try {
      const emp  = empleados.find(e => e.id === empleado);
      const emp2 = empresas.find(e => e.id === emp?.empresaId);
      const desde = new Date(anyo, 0, 1, 0, 0, 0, 0);
      const hasta = new Date(anyo, 11, 31, 23, 59, 59, 999);

      // Una sola consulta para todo el año; luego se agrupa por mes
      const { diasOrdenados } = await procesarEmpleado(empleado, desde, hasta);

      const meses = MESES.map(() => ({ mins: 0, dias: 0 }));
      diasOrdenados.forEach(d => {
        const m = parseInt((d.fecha || "").split("/")[1], 10) - 1;   // fecha dd/MM/yyyy
        if (m >= 0 && m < 12) {
          meses[m].mins += d.totalMins;
          if (d.totalMins > 0) meses[m].dias += 1;
        }
      });

      setInforme({
        emp, empresa: emp2, anyo, meses,
        totalMins: meses.reduce((a, m) => a + m.mins, 0),
        totalDias: meses.reduce((a, m) => a + m.dias, 0),
      });
    } catch (e) {
      console.error(e);
      setError("Error generando el informe: " + e.message);
    }
    setCargando(false);
  };

  return (
    <div>
      <style>{`
        @media print {
          .no-print, .sidebar, .mobile-nav, .desktop-topbar, nav, header { display:none!important; }
          .main-wrapper { margin-left:0!important; width:100%!important; }
          .main-content { padding:0!important; }
          .app-shell { display:block!important; }
          body { background:#fff!important; margin:0; padding:0; }
          .print-area { box-shadow:none!important; border:none!important; }
          * { -webkit-print-color-adjust:exact!important; print-color-adjust:exact!important; }
        }
      `}</style>

      <div className="no-print">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, flexWrap: "wrap", gap: 10 }}>
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>Informe anual de horas</h1>
          {informe && <button className="btn btn-primary" onClick={() => window.print()}>🖨 Imprimir / Guardar PDF</button>}
        </div>

        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            {!esRRHH && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Empresa</label>
                <select className="form-input form-select" value={empresa}
                  onChange={e => { setEmpresa(e.target.value); setEmpleado(""); }}>
                  <option value="">Todas las empresas</option>
                  {empresas.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                </select>
              </div>
            )}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Empleado</label>
              <select className="form-input form-select" value={empleado} onChange={e => setEmpleado(e.target.value)}>
                <option value="">Selecciona empleado...</option>
                {empsFiltrados.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Año</label>
              <select className="form-input form-select" value={anyo} onChange={e => setAnyo(Number(e.target.value))}>
                {ANYOS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <button className="btn btn-primary" onClick={generar} disabled={!empleado || cargando}>
              {cargando ? "Generando..." : "Generar informe"}
            </button>
            {error && <span style={{ marginLeft: 12, color: "#C0392B", fontSize: 13 }}>{error}</span>}
          </div>
        </div>
      </div>

      {informe && (
        <div className="print-area" style={{
          background: "#fff", border: "1px solid #E5E7EB", borderRadius: 12,
          padding: "32px 40px", maxWidth: 800, margin: "0 auto",
        }}>
          <div style={{ borderBottom: "3px solid #1B3A6B", paddingBottom: 16, marginBottom: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h2 style={{ fontSize: 22, fontWeight: 700, color: "#1B3A6B", margin: 0 }}>RESUMEN ANUAL DE JORNADA</h2>
                <p style={{ fontSize: 13, color: "#6B7280", margin: "4px 0 0" }}>Real Decreto-Ley 8/2019 · Artículo 34.9 ET</p>
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#1B3A6B" }}>{informe.anyo}</div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24, background: "#EBF2FB", borderRadius: 8, padding: "16px 20px" }}>
            <div>
              <div style={{ fontSize: 11, color: "#6B7280", fontWeight: 600, marginBottom: 4 }}>EMPRESA</div>
              <div style={{ fontWeight: 600 }}>{informe.empresa?.nombre || "—"}</div>
              <div style={{ fontSize: 13, color: "#6B7280" }}>CIF: {informe.empresa?.cif || "—"}</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#6B7280", fontWeight: 600, marginBottom: 4 }}>EMPLEADO</div>
              <div style={{ fontWeight: 600 }}>{informe.emp?.nombre}</div>
              <div style={{ fontSize: 13, color: "#6B7280" }}>{informe.emp?.categoria || "—"} · Jornada {informe.emp?.jornada}</div>
            </div>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ background: "#1B3A6B" }}>
                {["Mes", "Total horas", "Días trabajados"].map(h => (
                  <th key={h} style={{ color: "#fff", padding: "9px 14px", textAlign: "left", fontWeight: 600, fontSize: 12 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {informe.meses.map((m, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? "#fff" : "#F9FAFB" }}>
                  <td style={{ padding: "8px 14px", borderBottom: "1px solid #F3F4F6" }}>{MESES[i]} {informe.anyo}</td>
                  <td style={{ padding: "8px 14px", borderBottom: "1px solid #F3F4F6", fontWeight: 600, color: m.mins ? "#111827" : "#9CA3AF" }}>{minsATexto(m.mins)}</td>
                  <td style={{ padding: "8px 14px", borderBottom: "1px solid #F3F4F6", color: m.dias ? "#111827" : "#9CA3AF" }}>{m.dias} {m.dias === 1 ? "día" : "días"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: "#1B3A6B" }}>
                <td style={{ padding: "10px 14px", color: "#fff", fontWeight: 600 }}>TOTAL {informe.anyo}</td>
                <td style={{ padding: "10px 14px", color: "#fff", fontWeight: 700, fontSize: 15 }}>{minsATexto(informe.totalMins)}</td>
                <td style={{ padding: "10px 14px", color: "#fff", fontWeight: 600 }}>{informe.totalDias} días</td>
              </tr>
            </tfoot>
          </table>

          <div style={{ marginTop: 16, fontSize: 11, color: "#6B7280", lineHeight: 1.6 }}>
            Las horas se calculan igual que en el informe mensual: se usan las horas de las incidencias
            aprobadas (olvido de entrada/salida) cuando existen. Se considera día trabajado el que suma horas.
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 20, marginTop: 32 }}>
            {["El/La Trabajador/a", "Responsable RRHH", "Sello empresa"].map(f => (
              <div key={f} style={{ borderTop: "1px solid #CBD5E0", paddingTop: 8, textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "#9CA3AF", marginBottom: 40 }}>{f}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
