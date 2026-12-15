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
 * Estrategia R3 v2.1 — Mix Multiformato Inteligente para tope máximo de $6.00 USD/día ($180/mes)
 * Prueba los 3 formatos (Video Reels 9:16 + Carrusel 1:1 + Estático 4:5) con solo 8 piezas base
 * (5 anuncios activos: 3 en WhatsApp $4/día + 2 en Lead Form $2/día), permitiendo además subir
 * cualquier formato adicional (estático, carrusel o video) sin límite en el Estudio de Creativos.
 */
export const R3_CREATIVE_BLUEPRINTS: AdCreativeGroupBlueprint[] = [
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
        label: 'Video Reels 9:16 · Demo Citas $175 (o Estático)',
        dimensions: '1080×1920 px · MP4/MOV (25–30s)',
        exactTextOnImage:
          '0–3s: "¿Te cancelan citas en WhatsApp?" · 3–13s: Grabación real del sistema de citas · 13–22s: "Demo en 48h · Entrega en 72h · $175 CONTRAENTREGA" · 22–28s: "Escríbenos por WhatsApp · Todo Ecuador"',
        visualGuide:
          'Video vertical 9:16 con subtítulos grandes y claros (70% ve sin audio), grabación de pantalla real + logo oficial RSD al cierre. También acepta imagen si prefieres probar estático.',
        metaSlideHeadline: 'Sistema de Citas a Medida · $175',
        metaSlideDescription: 'Demo en 48h · Pago 100% Contraentrega',
      },
    ],
  },
  {
    adGroupCode: 'R3_WA_CRM_CampoExcel_Carrusel',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    recommendedFormat: 'carousel',
    budgetLabel: 'Campaña 1 · WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 2 (CARRUSEL 4 LÁMINAS) — CRM Servicios de Campo y Salir de Excel',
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
    adGroupCode: 'R3_WA_PAN_Merma_Static',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    recommendedFormat: 'static',
    budgetLabel: 'Campaña 1 · WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 3 (ESTÁTICO 4:5) — Panaderías: Control de Pedidos y Merma',
    segment: 'Dueños y administradores de panaderías y reposterías en Todo Ecuador (25–58)',
    formatLabel: 'Imagen Estática Vertical 4:5 (1080×1350 px) o Video',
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
        label: 'Estático 4:5 · Panaderías (o Video corto)',
        dimensions: '1080×1350 px (4:5) / MP4',
        exactTextOnImage:
          'Badge: "PANADERÍAS EN TODO ECUADOR" · Titular: "El pan que sobra cada día cuesta más que tener tu propio sistema" · Destacado verde: "Producción · Pedidos fijos · Merma · Demo 48h · Pago CONTRAENTREGA desde $175"',
        visualGuide:
          'Foto editorial cálida/oscura de panadería + mockup tablet en mostrador. 1 sola imagen de alto impacto para probar Estático vs Video vs Carrusel dentro del mismo presupuesto de $4/día.',
        metaSlideHeadline: 'Controla pedidos y merma · Contraentrega',
        metaSlideDescription: 'Demo en 48h · Entrega en 72h · RSD',
      },
    ],
  },
  {
    adGroupCode: 'R3_FORM_CRM_Video_Reels',
    campaignName: 'RSD_R3_FORM_Citas_CRM_EC',
    campaignChannel: 'lead_form',
    recommendedFormat: 'video',
    budgetLabel: 'Campaña 2 · Formulario Instantáneo ($2/día · CAPI CRM)',
    title: 'Anuncio 4 (VIDEO REELS) — Lead Form: CRM a Medida Demo 48h',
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
        label: 'Video Reels 9:16 · Demo CRM Real (o Estático)',
        dimensions: '1080×1920 px · MP4/MOV (25–30s)',
        exactTextOnImage:
          '0–3s: "¿Clientes perdidos en WhatsApp y Excel?" · 3–14s: Pantalla real del CRM RSD · 14–23s: "Demo en 48h · Entrega en 72h · Contraentrega desde $175" · 23–28s: "Toca Cotizar (30 segundos)"',
        visualGuide:
          'Grabación real de tu CRM en pantalla (puede ser grabada desde tu PC/celular en vertical) con subtítulos grandes de alto contraste + logo oficial RSD.',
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
    title: 'Anuncio 5 (ESTÁTICO 4:5) — Lead Form: Sistema de Citas ($175)',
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
          'Vertical 4:5 con mockup móvil de calendario de citas al centro y máximo contraste en precio y garantía contraentrega. Prueba Estático vs Video dentro de Campaña 2 ($2/día).',
        metaSlideHeadline: 'Sistema de Citas $175 · Contraentrega',
        metaSlideDescription: 'Demo gratis en 48h · Todo Ecuador',
      },
    ],
  },
];

export const TOTAL_R3_REQUIRED_SLOTS = R3_CREATIVE_BLUEPRINTS.reduce(
  (sum, g) => sum + g.slots.length,
  0
);
