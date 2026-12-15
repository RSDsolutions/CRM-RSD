export interface CreativeSlotBlueprint {
  slotCode: string;
  adGroupCode: string;
  slideOrder: number;
  adFormat: 'carousel_slide' | 'single_image' | 'video';
  recommendedMedia: 'image' | 'video';
  label: string;
  dimensions: string;
  exactTextOnImage: string;
  visualGuide: string;
  metaSlideHeadline: string;
  metaSlideDescription: string;
}

export interface AdCreativeGroupBlueprint {
  adGroupCode: string;
  campaignName: string;
  campaignChannel: 'whatsapp' | 'lead_form';
  recommendedFormat: 'video' | 'carousel' | 'static';
  budgetLabel: string;
  title: string;
  segment: string;
  formatLabel: string;
  primaryText: string;
  headline: string;
  description: string;
  aiPrompt: string;
  videoScript?: string;
  slots: CreativeSlotBlueprint[];
}

/**
 * Estrategia R3 v2.2 — Catálogo Completo Multiformato (Tope máximo $6.00 USD/día = $180/mes)
 * Conserva TODOS los formatos sin descartar ninguno:
 *   - 2 Videos Reels 9:16 (Citas WA + CRM Lead Form)
 *   - 3 Carruseles 1:1 de 4 láminas (Citas WA + CRM/Campo WA + Panaderías WA)
 *   - 3 Estáticos 4:5 (Panaderías WA + Citas Lead Form + CRM/Campo Lead Form)
 * Total: 8 anuncios / 17 piezas + carga libre ilimitada.
 * Con tope $6.00/día ($4 WA + $2 Lead Form), Meta CBO prueba los formatos y a los 5–7 días
 * desactivamos directamente los que no conviertan para concentrar todo el presupuesto en ganadores.
 */
export const R3_CREATIVE_BLUEPRINTS: AdCreativeGroupBlueprint[] = [
  // ─── CAMPAÑA 1: WHATSAPP ($4/DÍA · TODO ECUADOR) ───
  {
    adGroupCode: 'R3_WA_CITAS_Video_Reels',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    recommendedFormat: 'video',
    budgetLabel: 'Campaña 1 · WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 1 (VIDEO REELS) — Sistema de Citas a Medida ($175 Contraentrega)',
    segment: 'Tatuajes, Estéticas, Clínicas, Odontología y Barberías en Todo Ecuador (25–58)',
    formatLabel: 'Video Reels 9:16 (1080×1920 · 25–30s · MP4/MOV)',
    primaryText:
      'Cada cita olvidada o mal anotada es dinero que pierdes en tu estudio, clínica o estética.\n\nEn RSD Solutions creamos tu Sistema de Citas a Medida adaptado a tus horarios y servicios:\n📅 Reservas ordenadas, historial de clientes y cero horarios cruzados.\n⚡ Demo funcional de tu negocio en 48 horas (sin anticipo).\n🚀 Entrega lista en 72 horas tras aprobar la demo.\n💵 Sistema de citas básico por $175 A CONTRAENTREGA — incluye 2 meses de soporte y mantenimiento (renovación anual solo $45 por hosting y dominio).\n\nAtendemos a todo Ecuador 100% remoto. Escríbenos hoy y mira cómo quedaría para tu negocio.',
    headline: 'Sistema de Citas a Medida · $175',
    description: 'Demo en 48h · Pago 100% Contraentrega',
    videoScript:
      '0–3s (Hook): Pantalla de WhatsApp con "perdón, me olvidé mi cita" + texto grande "¿Citas perdidas cada semana?".\n3–13s (Demo real): Grabación real del celular mostrando el calendario de citas RSD reservando y confirmando en 2 toques.\n13–22s (Oferta cero riesgo): Texto grande en pantalla: "Demo en 48h ($0) · Entrega en 72h · Pagas $175 A CONTRAENTREGA + 2 meses de soporte".\n22–28s (CTA): "Atendemos a todo Ecuador. Toca WhatsApp y te mostramos cómo quedaría para tu negocio." + Logo oficial RSD.',
    aiPrompt:
      'Vertical 9:16 (1080x1920) fast-paced SaaS Reels video, 25-30 seconds, dark slate aesthetic (#020617) with emerald (#10B981) and indigo (#6366F1) bold Spanish captions centered in safe zone, first 3 seconds hook about missed WhatsApp appointments, middle showing real screen recording of an appointment booking app, closing badge "$175 CONTRAENTREGA · Demo 48h · Entrega 72h", clean space for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-002-VIDEO',
        adGroupCode: 'R3_WA_CITAS_Video_Reels',
        slideOrder: 1,
        adFormat: 'video',
        recommendedMedia: 'video',
        label: 'Video Reels 9:16 · Demo Citas $175',
        dimensions: '1080×1920 px · MP4/MOV (25–30s)',
        exactTextOnImage:
          '0–3s: "¿Te cancelan citas en WhatsApp?" · 3–13s: Grabación real del sistema de citas · 13–22s: "Demo en 48h · Entrega en 72h · $175 CONTRAENTREGA" · 22–28s: "Escríbenos por WhatsApp · Todo Ecuador"',
        visualGuide:
          'Video vertical 9:16 con subtítulos grandes y claros (70% ve sin audio), grabación de pantalla real + logo oficial RSD al cierre.',
        metaSlideHeadline: 'Sistema de Citas a Medida · $175',
        metaSlideDescription: 'Demo en 48h · Pago 100% Contraentrega',
      },
    ],
  },
  {
    adGroupCode: 'R3_WA_CITAS_Carrusel',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    recommendedFormat: 'carousel',
    budgetLabel: 'Campaña 1 · WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 2 (CARRUSEL 4 LÁMINAS) — Sistema de Citas a Medida ($175 Contraentrega)',
    segment: 'Tatuajes, Estéticas, Clínicas, Odontología y Barberías en Todo Ecuador (25–58)',
    formatLabel: 'Carrusel · 4 láminas (1080×1080 px)',
    primaryText:
      'Cada cita olvidada o mal anotada es dinero que pierdes en tu estudio, clínica o estética.\n\nEn RSD Solutions creamos tu Sistema de Citas a Medida adaptado a tus horarios y servicios:\n📅 Reservas ordenadas, historial de clientes y cero horarios cruzados.\n⚡ Demo funcional de tu negocio en 48 horas (sin anticipo).\n🚀 Entrega lista en 72 horas tras aprobar la demo.\n💵 Sistema de citas básico por $175 A CONTRAENTREGA — incluye 2 meses de soporte y mantenimiento (renovación anual solo $45 por hosting y dominio).\n\nAtendemos a todo Ecuador 100% remoto. Escríbenos hoy y mira cómo quedaría para tu negocio.',
    headline: 'Sistema de Citas a Medida · $175',
    description: 'Demo en 48h · Pago 100% Contraentrega',
    aiPrompt:
      'Modern minimalist B2B SaaS carousel slide, 1080x1080, dark slate background (#020617), indigo (#6366F1) and emerald (#10B981) accents, crisp UI mockup of an appointment booking mobile app for tattoo studios, beauty clinics and barbershops, bold Spanish typography, generous margins, leave top-left corner clean for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-002-S1',
        adGroupCode: 'R3_WA_CITAS_Carrusel',
        slideOrder: 1,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 1 · Dolor (Citas perdidas)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "¿Citas perdidas en WhatsApp y clientes que no llegan?" · Badge rojo: "Cada hueco en tu agenda es dinero perdido"',
        visualGuide:
          'Fondo #020617; burbuja WhatsApp "Perdón, olvidé mi cita" + cuaderno tachado + flecha deslizar →. Logo oficial RSD arriba.',
        metaSlideHeadline: '¿Pierdes clientes por citas mal anotadas?',
        metaSlideDescription: 'Agenda profesional a tu medida',
      },
      {
        slotCode: 'CRE-002-S2',
        adGroupCode: 'R3_WA_CITAS_Carrusel',
        slideOrder: 2,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 2 · Tu Sistema Propio',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Tu propio Sistema de Citas hecho a tu medida" · Bullets: "• Agenda por especialista/artista · • Ficha e historial · • Celular y PC"',
        visualGuide:
          'Mockup celular + laptop mostrando calendario dark-mode con citas confirmadas en verde esmeralda. Badges: Tatuajes · Estéticas · Clínicas · Barberías.',
        metaSlideHeadline: 'Tu sistema propio · Sin mensualidades caras',
        metaSlideDescription: 'Hecho para tu negocio en Ecuador',
      },
      {
        slotCode: 'CRE-002-S3',
        adGroupCode: 'R3_WA_CITAS_Carrusel',
        slideOrder: 3,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 3 · Cero Riesgo ($175)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Cero riesgo: pagas cuando esté listo" · 3 pasos: "1. Demo en 48h ($0) → 2. Entrega en 72h → 3. Pagas $175 CONTRAENTREGA" · Pie: "2 meses soporte · Renovación $45/año"',
        visualGuide:
          'Tarjetas oscuras con iconos (reloj, cohete, escudo esmeralda) destacando "$175 CONTRAENTREGA" como foco principal.',
        metaSlideHeadline: 'Demo en 48h · Entrega en 72h · $175',
        metaSlideDescription: 'Pago 100% contraentrega + 2 meses soporte',
      },
      {
        slotCode: 'CRE-002-S4',
        adGroupCode: 'R3_WA_CITAS_Carrusel',
        slideOrder: 4,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 4 · CTA WhatsApp',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Pide tu diagnóstico gratis hoy" · Subtítulo: "Todo Ecuador 100% remoto · Solo aceptas la demo y construimos tu app" · Botón: "Escríbenos por WhatsApp →"',
        visualGuide:
          'Degradado indigo/slate limpio, mockup del sistema + sello "$0 de anticipo" + logo oficial RSD grande y claro.',
        metaSlideHeadline: 'Pide tu demo gratis por WhatsApp',
        metaSlideDescription: 'Todo Ecuador · 100% remoto',
      },
    ],
  },
  {
    adGroupCode: 'R3_WA_CRM_CampoExcel_Carrusel',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    recommendedFormat: 'carousel',
    budgetLabel: 'Campaña 1 · WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 3 (CARRUSEL 4 LÁMINAS) — CRM Servicios de Campo y Salir de Excel',
    segment: 'Servicios técnicos, talleres, comercializadoras y pymes en Todo Ecuador (25–58)',
    formatLabel: 'Carrusel · 4 láminas (1080×1080 px)',
    primaryText:
      'Si tus clientes, cotizaciones o trabajos en campo se pierden entre chats de WhatsApp y hojas de Excel, el problema no es tu equipo: es no tener un sistema hecho para cómo realmente trabajas.\n\nEn RSD Solutions (Ecuador) creamos tu CRM a medida:\n✅ Control de clientes, cotizaciones, técnicos/órdenes y cobros en un solo lugar.\n⚡ Demo funcional personalizada en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas al aceptar la demo.\n💵 Pagas 100% A CONTRAENTREGA (desde $175, con 2 meses de soporte incluidos y $45/año hosting y dominio).\n\nAtendemos a todo Ecuador. Escríbenos ahora y ordena tu negocio esta misma semana.',
    headline: 'Tu CRM a medida · Pago contraentrega',
    description: 'Demo en 48h · Entrega en 72h · Desde $175',
    aiPrompt:
      'Clean dark-mode B2B SaaS carousel slide, 1080x1080, background #020617, modern Kanban CRM dashboard showing Lead -> Quote -> Field Technician -> Paid in indigo and emerald accents, crisp Spanish headlines, minimal clutter, top-left clean space for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-001-S1',
        adGroupCode: 'R3_WA_CRM_CampoExcel_Carrusel',
        slideOrder: 1,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 1 · Dolor (WhatsApp + Excel)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "¿Cuántas ventas y órdenes pierdes por manejar todo en WhatsApp y Excel?" · Subtítulo: "Si dependes de preguntar por chat en qué va cada trabajo, tu negocio tiene fuga."',
        visualGuide:
          'Fondo #020617; hojas Excel desordenadas + notificaciones rojas WhatsApp + flecha deslizar →. Logo RSD arriba.',
        metaSlideHeadline: 'Sal del caos de WhatsApp y Excel',
        metaSlideDescription: 'CRM hecho a la medida de tu negocio',
      },
      {
        slotCode: 'CRE-001-S2',
        adGroupCode: 'R3_WA_CRM_CampoExcel_Carrusel',
        slideOrder: 2,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 2 · Tablero CRM Propio',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Tu CRM a medida: del contacto al cobro en una sola pantalla" · Flujo: Lead → Cotización → Técnico/Orden → Evidencia → Cobro',
        visualGuide:
          'Mockup nítido de tablero Kanban/CRM estilo oscuro RSD con estados en indigo y verde esmeralda.',
        metaSlideHeadline: 'Controla clientes, técnicos y cobros',
        metaSlideDescription: 'Sin licencias caras por usuario',
      },
      {
        slotCode: 'CRE-001-S3',
        adGroupCode: 'R3_WA_CRM_CampoExcel_Carrusel',
        slideOrder: 3,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 3 · Comparativa Cero Riesgo',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "No pagues anticipos ni esperes 3 meses" · Agencias (tachado): 8–12 semanas + 50% anticipo · RSD (verde): 48h Demo · 72h Entrega · Pago CONTRAENTREGA desde $175',
        visualGuide:
          'Comparativa limpia de 2 columnas (gris tachada vs verde esmeralda) con máximo contraste en móvil.',
        metaSlideHeadline: 'Demo 48h · Entrega 72h · Contraentrega',
        metaSlideDescription: 'Desde $175 con 2 meses de soporte',
      },
      {
        slotCode: 'CRE-001-S4',
        adGroupCode: 'R3_WA_CRM_CampoExcel_Carrusel',
        slideOrder: 4,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 4 · CTA WhatsApp',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Hacemos la demo de tu negocio gratis" · Subtítulo: "Servicios técnicos · Talleres · Comercializadoras · Todo Ecuador" · Botón: "Cotizar por WhatsApp →"',
        visualGuide:
          'Vista móvil + PC del CRM + badge "2 meses de soporte incluidos" + logo oficial RSD intacto.',
        metaSlideHeadline: 'Solicita tu diagnóstico gratis hoy',
        metaSlideDescription: 'Todo Ecuador · 100% remoto',
      },
    ],
  },
  {
    adGroupCode: 'R3_WA_PAN_Merma_Carrusel',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    recommendedFormat: 'carousel',
    budgetLabel: 'Campaña 1 · WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 4 (CARRUSEL 4 LÁMINAS) — Panaderías: Pedidos, Producción y Merma',
    segment: 'Dueños y administradores de panaderías y reposterías en Todo Ecuador (25–58)',
    formatLabel: 'Carrusel · 4 láminas (1080×1080 px)',
    primaryText:
      'El pan que sobra al cierre se pierde y casi nunca se anota. Y los pedidos especiales perdidos en chats o papeles te cuestan clientes cada semana.\n\nEn RSD Solutions (Ecuador) desarrollamos el sistema a la medida de tu panadería:\n🥖 Registro simple de ventas por turno, producción diaria, merma y pedidos fijos.\n⚡ Demo funcional de tu panadería en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas si apruebas la demo.\n💵 Pagas 100% A CONTRAENTREGA (desde $175, con 2 meses de soporte incluidos).\n\nAtendemos a panaderías en todo Ecuador 100% remoto. Escríbenos hoy.',
    headline: 'Controla pedidos y merma · Contraentrega',
    description: 'Demo en 48h · Entrega en 72h · Desde $175',
    aiPrompt:
      'Warm dark editorial bakery photography blended with modern dark-mode tablet UI showing bread production, fixed orders and daily waste tracking, 1080x1080 square carousel slide, high contrast Spanish typography, emerald highlights, clean corner for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-003-S1',
        adGroupCode: 'R3_WA_PAN_Merma_Carrusel',
        slideOrder: 1,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 1 · Dolor (Merma diaria)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "El pan que sobra o falta cada día cuesta más que tener tu propio sistema" · Subtítulo: "Deja de adivinar cuánto producir cada turno."',
        visualGuide:
          'Fotografía editorial cálida/oscura de panadería profesional con overlay oscuro elegante y texto blanco súper legible. Logo RSD arriba.',
        metaSlideHeadline: 'Reduce merma y ordena tus pedidos',
        metaSlideDescription: 'Sistema a la medida de tu panadería',
      },
      {
        slotCode: 'CRE-003-S2',
        adGroupCode: 'R3_WA_PAN_Merma_Carrusel',
        slideOrder: 2,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 2 · Turno en 1 Pantalla',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Todo tu turno en una sola pantalla" · 3 bullets: "• Producción diaria · • Pedidos de clientes fijos · • Control de sobrantes y caja"',
        visualGuide:
          'Tablet/celular moderno en mostrador mostrando panel limpio de panadería con indicadores de producción y entregas.',
        metaSlideHeadline: 'Simple de usar para todo tu personal',
        metaSlideDescription: 'Control desde celular o tablet',
      },
      {
        slotCode: 'CRE-003-S3',
        adGroupCode: 'R3_WA_PAN_Merma_Carrusel',
        slideOrder: 3,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 3 · Demo 48h + Contraentrega',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Ves tu demo en 48h y pagas recién al recibirla" · Destacado verde: "Entrega en 72h · Pago 100% Contraentrega · Desde $175"',
        visualGuide:
          'Diseño oscuro limpio con iconos de 3 pasos + sello esmeralda "2 meses de soporte incluidos".',
        metaSlideHeadline: 'Demo en 48h · Pago 100% Contraentrega',
        metaSlideDescription: 'Sin anticipos · Desde $175',
      },
      {
        slotCode: 'CRE-003-S4',
        adGroupCode: 'R3_WA_PAN_Merma_Carrusel',
        slideOrder: 4,
        adFormat: 'carousel_slide',
        recommendedMedia: 'image',
        label: 'Lámina 4 · CTA WhatsApp',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Diagnóstico gratis para tu panadería" · Subtítulo: "Atendemos a todo Ecuador · Sin anticipos" · Botón: "Escribir por WhatsApp →"',
        visualGuide:
          'Fondo dark slate limpio + mockup del sistema + logo oficial RSD Solutions intacto.',
        metaSlideHeadline: 'Escríbenos y pide tu demo gratis',
        metaSlideDescription: 'Todo Ecuador · 100% remoto',
      },
    ],
  },
  {
    adGroupCode: 'R3_WA_PAN_Merma_Static',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    recommendedFormat: 'static',
    budgetLabel: 'Campaña 1 · WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 5 (ESTÁTICO 4:5) — Panaderías: Oferta Directa 1 Imagen',
    segment: 'Dueños y administradores de panaderías y reposterías en Todo Ecuador (25–58)',
    formatLabel: 'Imagen Estática Vertical 4:5 (1080×1350 px)',
    primaryText:
      'El pan que sobra al cierre se pierde y casi nunca se anota. Y los pedidos especiales perdidos en chats o papeles te cuestan clientes cada semana.\n\nEn RSD Solutions (Ecuador) desarrollamos el sistema a la medida de tu panadería:\n🥖 Registro simple de ventas por turno, producción diaria, merma y pedidos fijos.\n⚡ Demo funcional de tu panadería en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas si apruebas la demo.\n💵 Pagas 100% A CONTRAENTREGA (desde $175, con 2 meses de soporte incluidos).\n\nAtendemos a panaderías en todo Ecuador 100% remoto. Escríbenos hoy.',
    headline: 'Controla pedidos y merma · Contraentrega',
    description: 'Demo en 48h · Entrega en 72h · Desde $175',
    aiPrompt:
      'Vertical 4:5 (1080x1350) dark-lit artisan bakery photography blended with sleek tablet UI showing daily bread production and waste tracking, dark slate overlay (#020617) with bold white headline and emerald badge "$175 CONTRAENTREGA · Demo 48h · Entrega 72h", clean top corner for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-003-STATIC',
        adGroupCode: 'R3_WA_PAN_Merma_Static',
        slideOrder: 1,
        adFormat: 'single_image',
        recommendedMedia: 'image',
        label: 'Estático 4:5 · Panaderías (vs Carrusel)',
        dimensions: '1080×1350 px (4:5)',
        exactTextOnImage:
          'Badge: "PANADERÍAS EN TODO ECUADOR" · Titular: "El pan que sobra cada día cuesta más que tener tu propio sistema" · Destacado verde: "Producción · Pedidos fijos · Merma · Demo 48h · Pago CONTRAENTREGA desde $175"',
        visualGuide:
          'Foto editorial cálida/oscura de panadería + mockup tablet en mostrador. Permite comparar Estático vs Carrusel y desactivar el de mayor costo.',
        metaSlideHeadline: 'Controla pedidos y merma · Contraentrega',
        metaSlideDescription: 'Demo en 48h · Entrega en 72h · RSD',
      },
    ],
  },

  // ─── CAMPAÑA 2: FORMULARIO INSTANTÁNEO + CAPI CRM ($2/DÍA · TODO ECUADOR) ───
  {
    adGroupCode: 'R3_FORM_CRM_Video_Reels',
    campaignName: 'RSD_R3_FORM_Citas_CRM_EC',
    campaignChannel: 'lead_form',
    recommendedFormat: 'video',
    budgetLabel: 'Campaña 2 · Formulario Instantáneo ($2/día · CAPI CRM)',
    title: 'Anuncio 6 (VIDEO REELS) — Lead Form: CRM a Medida Demo 48h',
    segment: 'Servicios técnicos, talleres y pymes en Todo Ecuador (25–58)',
    formatLabel: 'Video Reels 9:16 (1080×1920 · 25–30s · MP4/MOV)',
    primaryText:
      'Si tus clientes, cotizaciones o trabajos en campo se pierden entre chats de WhatsApp y hojas de Excel, diseña tu CRM propio hecho exactamente para tu negocio.\n\n✅ Control de clientes, órdenes, técnicos y cobros.\n⚡ Demo funcional en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas tras aprobar la demo.\n💵 Pagas 100% A CONTRAENTREGA desde $175 (con 2 meses de soporte incluidos).\n\nToca "Cotizar" y solicita tu diagnóstico gratis en 30 segundos.',
    headline: 'Tu CRM a Medida · Pago Contraentrega',
    description: 'Demo en 48h · Entrega 72h · Todo Ecuador',
    videoScript:
      '0–3s (Hook): Captura rápida de chats sin responder + Excel tachado: "Si tu equipo sigue pasando pedidos de WhatsApp a Excel, estás perdiendo ventas".\n3–14s (Demo real): Pantalla real del CRM RSD moviendo tarjetas de Nuevo → Cotizado → Técnico → Cobrado.\n14–23s (Cero riesgo): "Sin anticipos ni esperas de 3 meses: Demo funcional en 48h, entrega en 72h y pagas contraentrega desde $175".\n23–28s (CTA): "Toca Cotizar, responde 2 preguntas rápidas y te contactamos hoy." + Logo oficial RSD.',
    aiPrompt:
      'Vertical 9:16 (1080x1920) B2B SaaS Reels video, 25-30 seconds, showing messy WhatsApp/Excel transitioning to a sleek dark-mode Kanban CRM screen recording, large readable Spanish captions, emerald highlight "Demo 48h · Entrega 72h · Pago Contraentrega $175", clean ending frame for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-001-VIDEO',
        adGroupCode: 'R3_FORM_CRM_Video_Reels',
        slideOrder: 1,
        adFormat: 'video',
        recommendedMedia: 'video',
        label: 'Video Reels 9:16 · Demo CRM Real',
        dimensions: '1080×1920 px · MP4/MOV (25–30s)',
        exactTextOnImage:
          '0–3s: "¿Clientes perdidos en WhatsApp y Excel?" · 3–14s: Pantalla real del CRM RSD · 14–23s: "Demo en 48h · Entrega en 72h · Contraentrega desde $175" · 23–28s: "Toca Cotizar (30 segundos)"',
        visualGuide:
          'Grabación real de tu CRM en pantalla (vertical) con subtítulos grandes de alto contraste + logo oficial RSD.',
        metaSlideHeadline: 'Tu CRM a Medida · Pago Contraentrega',
        metaSlideDescription: 'Demo en 48h · Entrega 72h · Todo Ecuador',
      },
    ],
  },
  {
    adGroupCode: 'R3_FORM_CITAS_Static',
    campaignName: 'RSD_R3_FORM_Citas_CRM_EC',
    campaignChannel: 'lead_form',
    recommendedFormat: 'static',
    budgetLabel: 'Campaña 2 · Formulario Instantáneo ($2/día · CAPI CRM)',
    title: 'Anuncio 7 (ESTÁTICO 4:5) — Lead Form: Sistema de Citas ($175)',
    segment: 'Tatuajes, Estéticas, Clínicas, Odontología y Barberías en Todo Ecuador (25–58)',
    formatLabel: 'Imagen Estática Vertical 4:5 (1080×1350 px)',
    primaryText:
      'Cada cita olvidada o mal anotada es dinero que pierdes en tu estudio, clínica o estética.\n\nEn RSD Solutions creamos tu Sistema de Citas a Medida:\n📅 Reservas ordenadas, historial de clientes y cero horarios cruzados.\n⚡ Demo funcional en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas al aprobar la demo.\n💵 $175 A CONTRAENTREGA (incluye 2 meses de soporte + $45/año hosting y dominio).\n\nToca "Cotizar" y cuéntanos tu negocio en 30 segundos.',
    headline: 'Sistema de Citas $175 · Contraentrega',
    description: 'Demo gratis en 48h · Todo Ecuador',
    aiPrompt:
      'Vertical 4:5 (1080x1350) high-converting B2B ad graphic, dark slate background (#020617), indigo pill badge on top, bold white headline, emerald highlight "$175 CONTRAENTREGA · Demo 48h · Entrega 72h", centered sleek smartphone mockup showing appointment booking calendar, bottom strip for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-002-STATIC',
        adGroupCode: 'R3_FORM_CITAS_Static',
        slideOrder: 1,
        adFormat: 'single_image',
        recommendedMedia: 'image',
        label: 'Estático 4:5 · Oferta Directa Citas $175',
        dimensions: '1080×1350 px (4:5)',
        exactTextOnImage:
          'Badge: "TODO ECUADOR · TATUAJES · ESTÉTICAS · CLÍNICAS · BARBERÍAS" · Titular: "Tu propio Sistema de Citas a Medida por $175" · Subtítulo verde: "Demo en 48h · Entrega en 72h · Pago 100% CONTRAENTREGA" · Pie: "$0 anticipo · 2 meses soporte · Logo RSD"',
        visualGuide:
          'Vertical 4:5 con mockup móvil de calendario de citas al centro y máximo contraste en precio y garantía contraentrega.',
        metaSlideHeadline: 'Sistema de Citas $175 · Contraentrega',
        metaSlideDescription: 'Demo gratis en 48h · Todo Ecuador',
      },
    ],
  },
  {
    adGroupCode: 'R3_FORM_CRM_CampoExcel_Static',
    campaignName: 'RSD_R3_FORM_Citas_CRM_EC',
    campaignChannel: 'lead_form',
    recommendedFormat: 'static',
    budgetLabel: 'Campaña 2 · Formulario Instantáneo ($2/día · CAPI CRM)',
    title: 'Anuncio 8 (ESTÁTICO 4:5) — Lead Form: CRM Servicios de Campo y Excel',
    segment: 'Servicios técnicos, talleres, comercializadoras y pymes en Todo Ecuador (25–58)',
    formatLabel: 'Imagen Estática Vertical 4:5 (1080×1350 px)',
    primaryText:
      'Si tus clientes, cotizaciones o trabajos en campo se pierden entre chats de WhatsApp y hojas de Excel, diseña tu CRM propio hecho exactamente para tu negocio.\n\n✅ Control de clientes, órdenes, técnicos y cobros en un solo lugar.\n⚡ Demo funcional en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas tras aprobar la demo.\n💵 Pagas 100% A CONTRAENTREGA desde $175 (con 2 meses de soporte incluidos).\n\nToca "Cotizar" y pide tu diagnóstico gratis en 30 segundos.',
    headline: 'Tu CRM a Medida · Pago Contraentrega',
    description: 'Demo en 48h · Entrega 72h · Todo Ecuador',
    aiPrompt:
      'Vertical 4:5 (1080x1350) high-converting B2B SaaS graphic, dark slate background (#020617), clean split comparison showing chaotic WhatsApp/Excel crossed out in subtle red vs sleek Kanban CRM dashboard in indigo and emerald, bold Spanish headline, badge "Demo 48h · Entrega 72h · Pago Contraentrega desde $175", bottom strip for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-001-STATIC',
        adGroupCode: 'R3_FORM_CRM_CampoExcel_Static',
        slideOrder: 1,
        adFormat: 'single_image',
        recommendedMedia: 'image',
        label: 'Estático 4:5 · CRM vs WhatsApp/Excel',
        dimensions: '1080×1350 px (4:5)',
        exactTextOnImage:
          'Badge: "TODO ECUADOR · SERVICIOS DE CAMPO · TALLERES · PYMES" · Titular: "Deja de perder clientes y órdenes en WhatsApp y Excel" · Subtítulo verde: "CRM a medida · Demo en 48h · Entrega en 72h · Pago CONTRAENTREGA" · Pie: "Desde $175 · 2 meses soporte · Logo RSD"',
        visualGuide:
          'Split vertical limpio: caja roja sutil (chats perdidos + Excel manual) vs mockup nítido del CRM RSD. Compite directo contra el Video CRM en Campaña 2 para dejar el mejor.',
        metaSlideHeadline: 'Tu CRM a Medida · Pago Contraentrega',
        metaSlideDescription: 'Demo en 48h · Entrega 72h · Todo Ecuador',
      },
    ],
  },
];

export const TOTAL_R3_REQUIRED_SLOTS = R3_CREATIVE_BLUEPRINTS.reduce(
  (sum, g) => sum + g.slots.length,
  0
);
