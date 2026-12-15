import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Política de Privacidad | RSDSOLUTIONS S.A.S.',
  description:
    'Política de Privacidad y Tratamiento de Datos Personales de RSDSOLUTIONS S.A.S. (Ecuador — LOPDP) para formularios de contacto, WhatsApp y Meta Lead Ads.',
};

export default function PrivacidadPage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-200 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <header className="border-b border-slate-800 pb-6 space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
            RSDSOLUTIONS S.A.S. · Ecuador
          </p>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Política de Privacidad y Protección de Datos Personales
          </h1>
          <p className="text-xs text-slate-400">
            Última actualización: 15 de diciembre de 2026 · Conforme a la Ley Orgánica de Protección
            de Datos Personales del Ecuador (LOPDP).
          </p>
        </header>

        <section className="space-y-3 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">1. Responsable del Tratamiento</h2>
          <p>
            <strong>RSDSOLUTIONS S.A.S.</strong> (en adelante, &ldquo;RSD Solutions&rdquo;), empresa
            ecuatoriana dedicada al desarrollo de software a medida, sistemas CRM, sistemas de citas
            y automatización para negocios, es responsable del tratamiento de los datos personales
            recopilados mediante formularios instantáneos de Meta (Facebook e Instagram), WhatsApp
            Business y nuestros canales comerciales.
          </p>
          <p>
            Correo de contacto y ejercicio de derechos:{' '}
            <a
              href="mailto:rsdsolutions.ec@gmail.com"
              className="text-indigo-400 hover:underline font-semibold"
            >
              rsdsolutions.ec@gmail.com
            </a>
            .
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">2. Datos que Recopilamos</h2>
          <p>
            Únicamente solicitamos la información estrictamente necesaria para atender tu solicitud
            de diagnóstico gratuito o demostración funcional personalizada:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-300">
            <li>Nombre y apellido del solicitante.</li>
            <li>Número de teléfono / WhatsApp y correo electrónico.</li>
            <li>Tipo de negocio, ciudad y necesidad operativa o tecnológica descrita por el titular.</li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">3. Finalidad del Tratamiento</h2>
          <ul className="list-disc pl-5 space-y-1 text-slate-300">
            <li>Contactar al interesado por WhatsApp, llamada o correo para coordinar su diagnóstico gratuito.</li>
            <li>Preparar y presentar una demostración funcional personalizada del sistema solicitado.</li>
            <li>Elaborar propuestas comerciales y brindar soporte y mantenimiento a clientes activos.</li>
            <li>Medir la efectividad interna de nuestras campañas publicitarias en Meta Ads mediante señales agregadas y cifradas (SHA-256).</li>
          </ul>
          <p>
            RSD Solutions <strong>no vende ni comercializa</strong> bases de datos de terceros.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">4. Seguridad y Conservación</h2>
          <p>
            Los datos se almacenan en infraestructura cifrada con control de acceso basado en roles
            (RBAC) y políticas de seguridad a nivel de fila (RLS). Conservamos los datos únicamente
            durante el tiempo necesario para la gestión comercial o relación contractual vigente.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">5. Derechos del Titular (LOPDP Ecuador)</h2>
          <p>
            Como titular puedes ejercer en cualquier momento tus derechos de acceso, rectificación,
            actualización, eliminación, oposición y portabilidad escribiendo a{' '}
            <a
              href="mailto:rsdsolutions.ec@gmail.com"
              className="text-indigo-400 hover:underline font-semibold"
            >
              rsdsolutions.ec@gmail.com
            </a>{' '}
            con el asunto <em>&ldquo;Solicitud de Datos Personales — LOPDP&rdquo;</em>. Atenderemos
            tu solicitud dentro de los plazos establecidos por la normativa ecuatoriana.
          </p>
        </section>
      </div>
    </main>
  );
}
