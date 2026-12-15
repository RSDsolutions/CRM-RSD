import { describe, expect, it } from 'vitest';
import {
  filterDocumentsForRole,
  getVisibleSectionsForRole,
  marketingSyncPayloadSchema,
} from '@/lib/marketing/hub-schema';
import { parseMarkdownBlocks } from '@/components/advertising/marketing-markdown';
import type { MarketingHubDocument } from '@/types/database.types';

function makeDoc(overrides: Partial<MarketingHubDocument>): MarketingHubDocument {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    workspace_key: 'rsd-default',
    organization_id: null,
    slug: 'test-doc',
    section_key: 'panorama',
    title: 'Documento de Prueba',
    subtitle: null,
    summary: null,
    source_path: 'CONTEXT/TEST.md',
    version_label: 'v1.0',
    status: 'borrador',
    owner_agent: 'RSD Marketing Director',
    highlights: [],
    structured_data: {},
    content_markdown: '# Hola',
    content_hash: 'abc123',
    display_order: 10,
    last_synced_at: '2026-12-15T10:00:00Z',
    synced_from: 'ide_script',
    approved_by: null,
    approved_at: null,
    created_at: '2026-12-15T10:00:00Z',
    updated_at: '2026-12-15T10:00:00Z',
    ...overrides,
  };
}

describe('Marketing AI Hub — Schema & RBAC', () => {
  it('valida payload correcto de sincronización IDE → CRM', () => {
    const parsed = marketingSyncPayloadSchema.safeParse({
      release_label: 'Estrategia v1.0',
      documents: [
        {
          slug: 'marketing-strategy',
          section_key: 'estrategia',
          title: 'Estrategia Maestra',
          status: 'aprobado',
          highlights: [{ label: 'Presupuesto', value: '$180/mes', tone: 'emerald' }],
          content_markdown: '# Estrategia\n\nContenido real.',
        },
      ],
      strategies: [
        {
          ide_slug: 'rsd-v1-citas',
          title: 'Sistemas de Citas $175',
          monthly_budget_usd: 90,
          target_cpl_usd: 2.0,
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it('rechaza payload vacío y slugs inválidos', () => {
    const empty = marketingSyncPayloadSchema.safeParse({ release_label: 'Vacío' });
    expect(empty.success).toBe(false);

    const badSlug = marketingSyncPayloadSchema.safeParse({
      documents: [
        {
          slug: 'INVALID SLUG!',
          section_key: 'panorama',
          title: 'Test',
        },
      ],
    });
    expect(badSlug.success).toBe(false);
  });

  it('restringe correctamente visibilidad por rol (admin vs comercial vs tecnico)', () => {
    const docs: MarketingHubDocument[] = [
      makeDoc({ slug: 'panorama-aprobado', section_key: 'panorama', status: 'aprobado' }),
      makeDoc({ slug: 'creativos-activo', section_key: 'creativos', status: 'activo' }),
      makeDoc({ slug: 'creativos-borrador', section_key: 'creativos', status: 'borrador' }),
      makeDoc({ slug: 'estrategia-aprobada', section_key: 'estrategia', status: 'aprobado' }),
      makeDoc({ slug: 'reportes-activo', section_key: 'reportes', status: 'activo' }),
    ];

    expect(filterDocumentsForRole(docs, 'admin')).toHaveLength(5);
    expect(getVisibleSectionsForRole('admin')).toHaveLength(7);

    const comercialDocs = filterDocumentsForRole(docs, 'comercial');
    expect(comercialDocs.map((d) => d.slug)).toEqual(['panorama-aprobado', 'creativos-activo']);
    expect(getVisibleSectionsForRole('comercial').map((s) => s.key)).toEqual([
      'panorama',
      'mercado',
      'creativos',
    ]);

    expect(filterDocumentsForRole(docs, 'tecnico')).toHaveLength(0);
    expect(getVisibleSectionsForRole('soporte')).toHaveLength(0);
  });
});

describe('Marketing AI Hub — Safe Markdown Parser', () => {
  it('parsea encabezados, tablas, listas, citas y bloques de código sin HTML crudo', () => {
    const md = [
      '# Título Principal',
      '',
      'Párrafo con **negrita** y `[VERIFICADO]`.',
      '',
      '> Cita estratégica importante',
      '',
      '| Col A | Col B |',
      '|---|---|',
      '| $175 | Contraentrega |',
      '',
      '- [x] Hecho',
      '- [ ] Pendiente',
      '',
      '```bash',
      'node sync-marketing-hub.mjs',
      '```',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'blockquote',
      'table',
      'ul',
      'code',
    ]);
    const table = blocks.find((b) => b.type === 'table');
    expect(table && table.type === 'table' ? table.headers : []).toEqual(['Col A', 'Col B']);
    expect(table && table.type === 'table' ? table.rows : []).toEqual([['$175', 'Contraentrega']]);
  });
});
