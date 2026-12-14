// src/pages/Empleados.jsx
import React, { useEffect, useState } from "react";
import { collection, getDocs, doc, updateDoc, deleteDoc, setDoc, query, where } from "firebase/firestore";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { initializeApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { auth, db } from "../lib/firebase";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../hooks/useToast";
import { useLang } from "../lib/LanguageContext";

function getSecondaryAuth() {
  const apps = getApps();
  const secondaryApp = apps.find(a => a.name === "secondary") ||
    initializeApp(auth.app.options, "secondary");
  return getAuth(secondaryApp);
}

const VACIO = { nombre:"", email:"", password:"", empresaId:"", categoria:"", jornada:"completa", rol:"empleado" };

export default function Empleados() {
  const { showToast, ToastUI } = useToast();
  const { user: adminUser, perfil } = useAuth();
  const { t } = useLang();
  const esRRHH = perfil?.rol === "rrhh";
  const miEmpresaId = perfil?.empresaId;
  const [empleados, setEmpleados] = useState([]);
  const [empresas,  setEmpresas]  = useState([]);
  const [modal,     setModal]     = useState(false);
  const [form,      setForm]      = useState(VACIO);
  const [editId,    setEditId]    = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [filtro,    setFiltro]    = useState("");

  useEffect(() => { cargar(); }, [perfil]);

  const cargar = async () => {
    if (!perfil) return;
    const [empSnap, usrSnap] = await Promise.all([
      getDocs(collection(db,"empresas")),
      esRRHH
        ? getDocs(query(collection(db,"usuarios"), where("empresaId","==",miEmpresaId)))
        : getDocs(collection(db,"usuarios")),
    ]);
    setEmpresas(empSnap.docs.map(d => ({ id:d.id, ...d.data() })));
    setEmpleados(usrSnap.docs.map(d => ({ id:d.id, ...d.data() })));
  };

  const abrir = (emp) => {
    if (emp) { setForm({...emp, password:""}); setEditId(emp.id); }
    else     { setForm({...VACIO, ...(esRRHH ? {empresaId: miEmpresaId} : {})}); setEditId(null); }
    setModal(true);
  };

  const guardar = async () => {
    if (!form.nombre || !form.email || !form.empresaId) {
      showToast("Nombre, email y empresa son obligatorios","error"); return;
    }
    if (!editId && !form.password) {
      showToast("La contrasena es obligatoria para nuevos empleados","error"); return;
    }
    setGuardando(true);
    try {
      if (editId) {
        await updateDoc(doc(db,"usuarios",editId), {
          nombre:form.nombre, empresaId:form.empresaId,
          categoria:form.categoria, jornada:form.jornada, rol:form.rol
        });
        showToast("Empleado actualizado","success");
      } else {
        const secondaryAuth = getSecondaryAuth();
        const cred = await createUserWithEmailAndPassword(secondaryAuth, form.email, form.password);
        const newUid = cred.user.uid;
        await secondaryAuth.signOut();
        await setDoc(doc(db,"usuarios",newUid), {
          nombre:form.nombre, email:form.email, empresaId:form.empresaId,
          categoria:form.categoria, jornada:form.jornada, rol:form.rol, activo:true
        });
        showToast(`Empleado "${form.nombre}" creado correctamente`,"success");
      }
      setModal(false); cargar();
    } catch(err) {
      if (err.code==="auth/email-already-in-use") showToast("Ese email ya esta registrado","error");
      else if (err.code==="auth/weak-password") showToast("La contrasena debe tener al menos 6 caracteres","error");
      else showToast("Error: "+err.message,"error");
    }
    setGuardando(false);
  };

  const eliminar = async (id) => {
    if (!window.confirm("Eliminar este empleado?")) return;
    await deleteDoc(doc(db,"usuarios",id));
    showToast("Empleado eliminado","success"); cargar();
  };

  // Dar de baja / reactivar: no borra nada, solo impide el acceso. Los informes siguen disponibles.
  const alternarActivo = async (e) => {
    const baja = e.activo !== false;           // true = vamos a dar de baja
    if (e.id === adminUser?.uid) { showToast("No puedes dar de baja tu propia cuenta","error"); return; }
    if (esRRHH && e.rol === "admin") { showToast("RRHH no puede modificar a un administrador","error"); return; }
    const msg = baja
      ? `¿Dar de baja a ${e.nombre}?\n\nNo podrá volver a entrar en la aplicación. Se conservan todos sus registros e informes.`
      : `¿Reactivar a ${e.nombre}? Podrá volver a acceder.`;
    if (!window.confirm(msg)) return;
    try {
      await updateDoc(doc(db,"usuarios",e.id), baja
        ? { activo:false, fechaBaja:new Date().toISOString().slice(0,10) }
        : { activo:true,  fechaBaja:"" });
      showToast(baja ? "Empleado dado de baja" : "Empleado reactivado","success");
      cargar();
    } catch(err) { showToast("Error: "+err.message,"error"); }
  };

  const empNombre = (id) => empresas.find(e => e.id===id)?.nombre || "—";
  const lista = filtro ? empleados.filter(e => e.empresaId===filtro) : empleados;

  return (
    <div>
      {ToastUI}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
        <h1 style={{ fontSize:22, fontWeight:700 }}>{t("emp_titulo")}</h1>
        <div style={{ display:"flex", gap:10 }}>
          {!esRRHH && (
            <select className="form-input form-select" style={{ width:"auto" }}
              value={filtro} onChange={e=>setFiltro(e.target.value)}>
              <option value="">{t("emp_todas_empresas")}</option>
              {empresas.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          )}
          <button className="btn btn-primary" onClick={()=>abrir(null)}>{t("emp_nuevo")}</button>
        </div>
      </div>

      <div className="card">
        <table className="tabla">
          <thead>
            <tr>
              <th>{t("emp_nombre")}</th><th>{t("emp_email")}</th>
              <th>{t("emp_empresa")}</th><th>{t("emp_categoria")}</th>
              <th>{t("emp_rol")}</th><th>Estado</th><th>{t("emp_acciones")}</th>
            </tr>
          </thead>
          <tbody>
            {lista.length===0 && (
              <tr><td colSpan={7} style={{ textAlign:"center", color:"#9CA3AF", padding:24 }}>
                {t("emp_sin_empleados")}
              </td></tr>
            )}
            {lista.map(e => (
              <tr key={e.id} style={e.activo===false ? { opacity:.55 } : undefined}>
                <td style={{ fontWeight:600 }}>{e.nombre}</td>
                <td style={{ fontSize:13, color:"#6B7280" }}>{e.email}</td>
                <td style={{ fontSize:13 }}>{empNombre(e.empresaId)}</td>
                <td>{e.categoria||"—"}</td>
                <td><span className={`badge ${e.rol==="admin"?"badge-blue":"badge-gray"}`}>{e.rol}</span></td>
                <td>
                  {e.activo===false
                    ? <span className="badge badge-red" title={e.fechaBaja ? "Baja desde "+e.fechaBaja : ""}>Baja{e.fechaBaja ? ` · ${e.fechaBaja}` : ""}</span>
                    : <span className="badge badge-green">Activo</span>}
                </td>
                <td style={{ display:"flex", gap:8 }}>
                  <button className="btn" style={{ padding:"5px 10px", fontSize:13 }} onClick={()=>abrir(e)}>{t("editar")}</button>
                  <button className="btn" style={{ padding:"5px 10px", fontSize:13 }} onClick={()=>alternarActivo(e)}
                    title={e.activo===false ? "Reactivar acceso" : "Dar de baja (bloquear acceso)"}>
                    {e.activo===false ? "▶ Reactivar" : "⏸ Baja"}
                  </button>
                  <button className="btn btn-red" style={{ padding:"5px 10px", fontSize:13 }} onClick={()=>eliminar(e.id)}>🗑</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="modal-overlay" onClick={()=>setModal(false)}>
          <div className="modal" onClick={e=>e.stopPropagation()}>
            <div className="modal-title">{editId ? t("emp_modal_editar") : t("emp_modal_nuevo")}</div>
            <div className="form-group">
              <label className="form-label">{t("emp_nombre_label")}</label>
              <input className="form-input" placeholder="Maria Lopez Garcia"
                value={form.nombre} onChange={e=>setForm({...form,nombre:e.target.value})} />
            </div>
            {!editId && <>
              <div className="form-group">
                <label className="form-label">{t("emp_email_label")}</label>
                <input className="form-input" type="email" placeholder="maria@empresa.com"
                  value={form.email} onChange={e=>setForm({...form,email:e.target.value})} />
              </div>
              <div className="form-group">
                <label className="form-label">{t("emp_pwd_label")}</label>
                <input className="form-input" type="text" placeholder="Minimo 6 caracteres"
                  value={form.password} onChange={e=>setForm({...form,password:e.target.value})} />
                <small style={{ color:"#9CA3AF", fontSize:12 }}>{t("emp_pwd_hint")}</small>
              </div>
            </>}
            <div className="form-group">
              <label className="form-label">{t("emp_empresa_label")}</label>
              {esRRHH ? (
                <input className="form-input" value={empresas.find(e=>e.id===miEmpresaId)?.nombre||""} disabled
                  style={{background:"#F9F9F9",color:"#9CA3AF"}}/>
              ) : (
                <select className="form-input form-select"
                  value={form.empresaId} onChange={e=>setForm({...form,empresaId:e.target.value})}>
                  <option value="">{t("emp_empresa_sel")}</option>
                  {empresas.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                </select>
              )}
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <div className="form-group">
                <label className="form-label">{t("emp_cat_label")}</label>
                <input className="form-input" placeholder="Comercial, Tecnico..."
                  value={form.categoria} onChange={e=>setForm({...form,categoria:e.target.value})} />
              </div>
              <div className="form-group">
                <label className="form-label">{t("emp_jornada_label")}</label>
                <select className="form-input form-select"
                  value={form.jornada} onChange={e=>setForm({...form,jornada:e.target.value})}>
                  <option value="completa">{t("emp_jornada_completa")}</option>
                  <option value="parcial">{t("emp_jornada_parcial")}</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">{t("emp_rol_label")}</label>
              <select className="form-input form-select"
                value={form.rol} onChange={e=>setForm({...form,rol:e.target.value})}>
                <option value="empleado">{t("emp_rol_empleado")}</option>
                <option value="rrhh">{t("emp_rol_rrhh")}</option>
                {!esRRHH && <option value="admin">{t("emp_rol_admin")}</option>}
              </select>
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={()=>setModal(false)}>{t("cancelar")}</button>
              <button className="btn btn-primary" onClick={guardar} disabled={guardando}>
                {guardando ? t("emp_creando") : t("emp_guardar")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
