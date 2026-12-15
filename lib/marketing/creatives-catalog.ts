export interface CreativeSlotBlueprint {
  slotCode: string;
  adGroupCode: string;
  slideOrder: number;
  adFormat: 'carousel_slide' | 'single_image';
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
  budgetLabel: string;
  title: string;
  segment: string;
  formatLabel: string;
  primaryText: string;
  headline: string;
  description: string;
  aiPrompt: string;
  slots: CreativeSlotBlueprint[];
}

export const R3_CREATIVE_BLUEPRINTS: AdCreativeGroupBlueprint[] = [
  {
    adGroupCode: 'R3_CITAS_175_Carrusel',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    budgetLabel: 'Campaña WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 1 — Sistema de Citas a Medida ($175 Contraentrega)',
    segment: 'Tatuajes, Estéticas, Clínicas, Odontología y Barberías (25–58 años)',
    formatLabel: 'Carrusel · 4 láminas (1080×1080 px)',
    primaryText:
      'Cada cita olvidada o mal anotada es dinero que pierdes en tu estudio, clínica o estética.\n\nEn RSD Solutions creamos tu Sistema de Citas a Medida adaptado a tus horarios y servicios:\n📅 Reservas ordenadas, historial de clientes y cero horarios cruzados.\n⚡ Demo funcional de tu negocio en 48 horas (sin anticipo).\n🚀 Entrega lista en 72 horas tras aprobar la demo.\n💵 Sistema de citas básico por $175 A CONTRAENTREGA — incluye 2 meses de soporte y mantenimiento (renovación anual solo $45 por hosting y dominio).\n\nAtendemos a todo Ecuador 100% remoto. Escríbenos hoy y mira cómo quedaría para tu negocio.',
    headline: 'Sistema de Citas a Medida · $175',
    description: 'Demo en 48h · Pago 100% Contraentrega',
    aiPrompt:
      'Modern minimalist B2B SaaS carousel slide, 1080x1080, dark slate background (#020617), indigo (#6366F1) and emerald (#10B981) accents, crisp clean UI mockup of an appointment booking mobile app for tattoo studios, beauty clinics and barbershops, bold clean sans-serif Spanish typography, high contrast, generous margins, leave top-left corner clean for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-002-S1',
        adGroupCode: 'R3_CITAS_175_Carrusel',
        slideOrder: 1,
        adFormat: 'carousel_slide',
        label: 'Lámina 1 · Dolor (Hook)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "¿Citas perdidas en WhatsApp y clientes que no llegan?" · Badge rojo: "Cada hueco en tu agenda es dinero perdido"',
        visualGuide:
          'Fondo oscuro #020617; burbuja WhatsApp "Perdón, olvidé mi cita" + cuaderno tachado + flecha deslizar →. Logo RSD oficial arriba.',
        metaSlideHeadline: '¿Pierdes clientes por citas mal anotadas?',
        metaSlideDescription: 'Sistema de citas $175 contraentrega',
      },
      {
        slotCode: 'CRE-002-S2',
        adGroupCode: 'R3_CITAS_175_Carrusel',
        slideOrder: 2,
        adFormat: 'carousel_slide',
        label: 'Lámina 2 · Solución Visual',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Tu propio Sistema de Citas hecho a tu medida" · Bullets: Agenda por especialista · Ficha e historial · Celular y PC',
        visualGuide:
          'Mockup limpio celular + laptop mostrando calendario moderno dark-mode con citas en verde esmeralda. Tags: Tatuajes · Estéticas · Clínicas · Barberías.',
        metaSlideHeadline: 'Tu sistema propio · Sin mensualidades caras',
        metaSlideDescription: 'Hecho a la medida de tu negocio',
      },
      {
        slotCode: 'CRE-002-S3',
        adGroupCode: 'R3_CITAS_175_Carrusel',
        slideOrder: 3,
        adFormat: 'carousel_slide',
        label: 'Lámina 3 · Cero Riesgo ($175)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Cero riesgo: pagas cuando esté listo" · 1. Demo en 48h ($0) → 2. Entrega en 72h → 3. Pagas $175 CONTRAENTREGA · Pie: 2 meses soporte · Renovación $45/año',
        visualGuide:
          '3 tarjetas limpias con iconos (reloj, cohete, escudo verde esmeralda) destacando "$175 CONTRAENTREGA" como foco principal.',
        metaSlideHeadline: 'Demo en 48h · Entrega en 72h · $175',
        metaSlideDescription: 'Incluye 2 meses de soporte',
      },
      {
        slotCode: 'CRE-002-S4',
        adGroupCode: 'R3_CITAS_175_Carrusel',
        slideOrder: 4,
        adFormat: 'carousel_slide',
        label: 'Lámina 4 · Llamado a la Acción',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Pide tu diagnóstico gratis hoy" · Subtítulo: "Todo Ecuador 100% remoto · $0 de anticipo" · Botón visual: "Escríbenos por WhatsApp →"',
        visualGuide:
          'Fondo degradado indigo/slate limpio, mockup del sistema finalizado + sello "$0 de anticipo" + logo oficial RSD grande y claro.',
        metaSlideHeadline: 'Pide tu demo gratis por WhatsApp',
        metaSlideDescription: 'Atendemos a todo Ecuador',
      },
    ],
  },
  {
    adGroupCode: 'R3_CRM_CampoExcel_Carrusel',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    budgetLabel: 'Campaña WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 2 — CRM a Medida (Servicios de Campo y Negocios en Excel)',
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
        adGroupCode: 'R3_CRM_CampoExcel_Carrusel',
        slideOrder: 1,
        adFormat: 'carousel_slide',
        label: 'Lámina 1 · Dolor (WhatsApp + Excel)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "¿Cuántas ventas y órdenes pierdes por manejar todo en WhatsApp y Excel?" · Subtítulo: "Si dependes de preguntar por chat en qué va cada trabajo, tu negocio tiene fuga."',
        visualGuide:
          'Fondo #020617; visual limpio de hojas Excel desordenadas + notificaciones rojas de WhatsApp + flecha deslizar →. Logo RSD arriba.',
        metaSlideHeadline: 'Sal del caos de WhatsApp y Excel',
        metaSlideDescription: 'CRM hecho a la medida de tu negocio',
      },
      {
        slotCode: 'CRE-001-S2',
        adGroupCode: 'R3_CRM_CampoExcel_Carrusel',
        slideOrder: 2,
        adFormat: 'carousel_slide',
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
        adGroupCode: 'R3_CRM_CampoExcel_Carrusel',
        slideOrder: 3,
        adFormat: 'carousel_slide',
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
        adGroupCode: 'R3_CRM_CampoExcel_Carrusel',
        slideOrder: 4,
        adFormat: 'carousel_slide',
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
    adGroupCode: 'R3_PAN_MermaPedidos_Carrusel',
    campaignName: 'RSD_R3_WA_Citas_CRM_EC',
    campaignChannel: 'whatsapp',
    budgetLabel: 'Campaña WhatsApp ($4/día · Todo Ecuador)',
    title: 'Anuncio 3 — Panaderías (Control de Pedidos, Producción y Merma)',
    segment: 'Dueños y administradores de panaderías y reposterías en Todo Ecuador (25–58)',
    formatLabel: 'Carrusel · 4 láminas (1080×1080 px)',
    primaryText:
      'El pan que sobra al cierre se pierde y casi nunca se anota. Y los pedidos especiales perdidos en chats o papeles te cuestan clientes cada semana.\n\nEn RSD Solutions (Ecuador) desarrollamos el sistema a la medida de tu panadería:\n🥖 Registro simple de ventas por turno, producción diaria, merma y pedidos fijos.\n⚡ Demo funcional de tu panadería en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas si apruebas la demo.\n💵 Pagas 100% A CONTRAENTREGA (desde $175, con 2 meses de soporte incluidos).\n\nAtendemos a panaderías en todo Ecuador 100% remoto. Escríbenos hoy.',
    headline: 'Controla pedidos y merma · Contraentrega',
    description: 'Demo en 48h · Entrega en 72h · RSD',
    aiPrompt:
      'Editorial dark-lit artisan bakery photography blended with modern tablet dashboard UI showing daily bread production, fixed orders and waste reduction metrics, dark slate overlay (#020617) with emerald accents, clean Spanish typography, top-left clean space for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-003-S1',
        adGroupCode: 'R3_PAN_MermaPedidos_Carrusel',
        slideOrder: 1,
        adFormat: 'carousel_slide',
        label: 'Lámina 1 · Dolor (Merma diaria)',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "El pan que sobra o falta cada día cuesta más que tener tu propio sistema" · Subtítulo: "Deja de adivinar cuánto producir cada turno."',
        visualGuide:
          'Fotografía editorial cálida/oscura de panadería profesional con overlay oscuro elegante y texto blanco súper legible. Logo RSD arriba.',
        metaSlideHeadline: 'Reduce merma y ordena tus pedidos',
        metaSlideDescription: 'Sistema hecho para tu panadería',
      },
      {
        slotCode: 'CRE-003-S2',
        adGroupCode: 'R3_PAN_MermaPedidos_Carrusel',
        slideOrder: 2,
        adFormat: 'carousel_slide',
        label: 'Lámina 2 · Control por Turno',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Todo tu turno en una sola pantalla" · Bullets: Producción diaria · Pedidos clientes fijos · Sobrantes y caja',
        visualGuide:
          'Tablet/celular moderno en mostrador mostrando panel limpio de panadería con indicadores claros.',
        metaSlideHeadline: 'Simple de usar para todo tu personal',
        metaSlideDescription: 'Producción, pedidos y sobrantes',
      },
      {
        slotCode: 'CRE-003-S3',
        adGroupCode: 'R3_PAN_MermaPedidos_Carrusel',
        slideOrder: 3,
        adFormat: 'carousel_slide',
        label: 'Lámina 3 · Demo 48h + Contraentrega',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Ves tu demo en 48h y pagas recién al recibirla" · Destacado: "Entrega en 72h · Pago 100% Contraentrega · Desde $175"',
        visualGuide:
          'Diseño oscuro limpio con iconos de 3 pasos + sello esmeralda "2 meses de soporte incluidos".',
        metaSlideHeadline: 'Demo en 48h · Pago 100% Contraentrega',
        metaSlideDescription: 'Sin anticipos · Desde $175',
      },
      {
        slotCode: 'CRE-003-S4',
        adGroupCode: 'R3_PAN_MermaPedidos_Carrusel',
        slideOrder: 4,
        adFormat: 'carousel_slide',
        label: 'Lámina 4 · CTA WhatsApp',
        dimensions: '1080×1080 px (1:1)',
        exactTextOnImage:
          'Titular: "Diagnóstico gratis para tu panadería" · Subtítulo: "Atendemos a todo Ecuador · Sin anticipos" · Botón: "Escribir por WhatsApp →"',
        visualGuide: 'Fondo dark slate limpio + mockup del sistema + logo oficial RSD Solutions.',
        metaSlideHeadline: 'Escríbenos y pide tu demo gratis',
        metaSlideDescription: 'Todo Ecuador · 100% remoto',
      },
    ],
  },
  {
    adGroupCode: 'R3_FORM_Citas_175_Static',
    campaignName: 'RSD_R3_FORM_Citas_CRM_EC',
    campaignChannel: 'lead_form',
    budgetLabel: 'Campaña Formulario Instantáneo ($2/día · CAPI CRM)',
    title: 'Anuncio 4 — Estático Lead Form: Sistema de Citas ($175)',
    segment: 'Tatuajes, Estéticas, Clínicas, Odontología y Barberías en Todo Ecuador (25–58)',
    formatLabel: 'Imagen Única Vertical · 4:5 (1080×1350 px)',
    primaryText:
      'Cada cita olvidada o mal anotada es dinero que pierdes en tu estudio, clínica o estética.\n\nEn RSD Solutions creamos tu Sistema de Citas a Medida:\n📅 Reservas ordenadas, historial de clientes y cero horarios cruzados.\n⚡ Demo funcional en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas al aprobar la demo.\n💵 $175 A CONTRAENTREGA (incluye 2 meses de soporte + $45/año hosting y dominio).\n\nToca "Cotizar" y cuéntanos tu negocio en 30 segundos.',
    headline: 'Sistema de Citas $175 · Contraentrega',
    description: 'Demo gratis en 48h · Todo Ecuador',
    aiPrompt:
      'Vertical 4:5 (1080x1350) high-converting B2B ad graphic, dark slate background (#020617), indigo pill badge on top, bold white headline, emerald highlight "$175 CONTRAENTREGA · Demo 48h · Entrega 72h", centered sleek smartphone mockup showing appointment booking calendar, bottom strip for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-002-STATIC',
        adGroupCode: 'R3_FORM_Citas_175_Static',
        slideOrder: 1,
        adFormat: 'single_image',
        label: 'Imagen Vertical 4:5 · Oferta Completa Citas',
        dimensions: '1080×1350 px (4:5)',
        exactTextOnImage:
          'Badge arriba: "TODO ECUADOR · TATUAJES · ESTÉTICAS · CLÍNICAS · BARBERÍAS" · Titular grande: "Tu propio Sistema de Citas a Medida por $175" · Subtítulo verde: "Demo en 48h · Entrega en 72h · Pago 100% CONTRAENTREGA" · Pie: "$0 anticipo · 2 meses soporte · Logo RSD"',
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
    budgetLabel: 'Campaña Formulario Instantáneo ($2/día · CAPI CRM)',
    title: 'Anuncio 5 — Estático Lead Form: CRM Campo y Salir de Excel',
    segment: 'Servicios técnicos, talleres y pymes en Todo Ecuador (25–58)',
    formatLabel: 'Imagen Única Vertical · 4:5 (1080×1350 px)',
    primaryText:
      'Si tus clientes, cotizaciones o trabajos en campo se pierden entre chats de WhatsApp y hojas de Excel, diseña tu CRM propio hecho exactamente para tu negocio.\n\n✅ Control de clientes, órdenes, técnicos y cobros.\n⚡ Demo funcional en 48 horas ($0 anticipo).\n🚀 Entrega lista en 72 horas tras aprobar la demo.\n💵 Pagas 100% A CONTRAENTREGA desde $175 (con 2 meses de soporte incluidos).\n\nToca "Cotizar" y solicita tu diagnóstico gratis en 30 segundos.',
    headline: 'Tu CRM a Medida · Pago Contraentrega',
    description: 'Demo en 48h · Entrega 72h · Todo Ecuador',
    aiPrompt:
      'Vertical 4:5 (1080x1350) B2B SaaS split comparison ad, dark slate background (#020617), top indigo badge, top subtle red card "Hoy: WhatsApp + Excel manual", bottom crisp emerald/indigo card showing modern Kanban CRM dashboard "Con RSD: Clientes, órdenes y cobros bajo control", bold Spanish headline, bottom space for official RSD Solutions logo.',
    slots: [
      {
        slotCode: 'CRE-001-STATIC',
        adGroupCode: 'R3_FORM_CRM_CampoExcel_Static',
        slideOrder: 1,
        adFormat: 'single_image',
        label: 'Imagen Vertical 4:5 · Antes vs Después CRM',
        dimensions: '1080×1350 px (4:5)',
        exactTextOnImage:
          'Badge arriba: "TODO ECUADOR · SERVICIOS DE CAMPO · TALLERES · PYMES" · Titular: "Deja de perder clientes y órdenes en WhatsApp y Excel" · Subtítulo verde: "CRM a medida · Demo 48h · Entrega 72h · Pago CONTRAENTREGA" · Pie: "Desde $175 · 2 meses soporte · Logo RSD"',
        visualGuide:
          'Split vertical limpio: caja roja sutil arriba (chats + Excel) vs tablero CRM RSD nítido abajo. Logo oficial RSD intacto.',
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
