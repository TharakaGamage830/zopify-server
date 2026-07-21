import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface MeiliProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  stockQuantity: number;
  categoryId: string | null;
  isActive: boolean;
  images: string[];
  createdAt: string;
}

@Injectable()
export class MeiliService implements OnModuleInit {
  private readonly logger = new Logger(MeiliService.name);
  private readonly host: string;
  private readonly apiKey: string;
  private readonly indexName = 'products';
  private isAvailable = false;

  constructor(private config: ConfigService) {
    this.host = this.config.get<string>('MEILI_HOST', 'http://localhost:7700');
    this.apiKey = this.config.get<string>('MEILI_API_KEY', '');
  }

  async onModuleInit() {
    await this.checkHealthAndSetup();
  }

  /**
   * Check if Meilisearch instance is reachable and configure the product index.
   */
  async checkHealthAndSetup(): Promise<boolean> {
    try {
      const res = await fetch(`${this.host}/health`, {
        headers: this.getHeaders(),
      });

      if (res.ok) {
        this.isAvailable = true;
        this.logger.log(`Meilisearch connection SUCCESS (${this.host})`);
        await this.configureIndex();
        return true;
      }
    } catch (e) {
      this.isAvailable = false;
      this.logger.warn(`Meilisearch offline at ${this.host} — using SQL fallback for search`);
    }
    return false;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  /**
   * Configure index settings (searchable, filterable, sortable attributes).
   */
  private async configureIndex() {
    try {
      // Ensure index exists
      await fetch(`${this.host}/indexes`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ uid: this.indexName, primaryKey: 'id' }),
      });

      // Set filterable attributes
      await fetch(`${this.host}/indexes/${this.indexName}/settings/filterable-attributes`, {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(['categoryId', 'isActive', 'price', 'stockQuantity']),
      });

      // Set searchable attributes
      await fetch(`${this.host}/indexes/${this.indexName}/settings/searchable-attributes`, {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(['name', 'description', 'slug']),
      });
    } catch (error) {
      this.logger.error('Failed to configure Meilisearch index settings', error);
    }
  }

  /**
   * Sync a single product to Meilisearch index.
   */
  async syncProduct(product: any): Promise<void> {
    if (!this.isAvailable) return;

    try {
      let imagesList: string[] = [];
      try {
        imagesList = typeof product.images === 'string' ? JSON.parse(product.images) : product.images || [];
      } catch (e) {}

      const doc: MeiliProduct = {
        id: product.id,
        name: product.name,
        slug: product.slug,
        description: product.description || '',
        price: Number(product.price),
        stockQuantity: product.stockQuantity,
        categoryId: product.categoryId,
        isActive: product.isActive,
        images: imagesList,
        createdAt: new Date(product.createdAt).toISOString(),
      };

      await fetch(`${this.host}/indexes/${this.indexName}/documents`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([doc]),
      });

      this.logger.log(`Synced product ${product.id} to Meilisearch`);
    } catch (error) {
      this.logger.error(`Failed to sync product ${product.id} to Meilisearch`, error);
    }
  }

  /**
   * Bulk sync all products to Meilisearch.
   */
  async syncAllProducts(products: any[]): Promise<void> {
    if (!this.isAvailable || products.length === 0) return;

    try {
      const docs: MeiliProduct[] = products.map((p) => {
        let imagesList: string[] = [];
        try {
          imagesList = typeof p.images === 'string' ? JSON.parse(p.images) : p.images || [];
        } catch (e) {}

        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          description: p.description || '',
          price: Number(p.price),
          stockQuantity: p.stockQuantity,
          categoryId: p.categoryId,
          isActive: p.isActive,
          images: imagesList,
          createdAt: new Date(p.createdAt).toISOString(),
        };
      });

      await fetch(`${this.host}/indexes/${this.indexName}/documents`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(docs),
      });

      this.logger.log(`Bulk synced ${docs.length} products to Meilisearch`);
    } catch (error) {
      this.logger.error('Failed to bulk sync products to Meilisearch', error);
    }
  }

  /**
   * Delete a product from Meilisearch index.
   */
  async deleteProduct(id: string): Promise<void> {
    if (!this.isAvailable) return;

    try {
      await fetch(`${this.host}/indexes/${this.indexName}/documents/${id}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });
      this.logger.log(`Deleted product ${id} from Meilisearch`);
    } catch (error) {
      this.logger.error(`Failed to delete product ${id} from Meilisearch`, error);
    }
  }

  /**
   * Perform a search query against Meilisearch with typo tolerance and autocomplete.
   */
  async search(query: string, options: { categoryId?: string; limit?: number; offset?: number } = {}) {
    if (!this.isAvailable) return null;

    try {
      const filters: string[] = [];
      if (options.categoryId) {
        filters.push(`categoryId = "${options.categoryId}"`);
      }

      const res = await fetch(`${this.host}/indexes/${this.indexName}/search`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          q: query,
          filter: filters.length > 0 ? filters.join(' AND ') : undefined,
          limit: options.limit || 20,
          offset: options.offset || 0,
        }),
      });

      if (!res.ok) return null;

      const data = await res.json();
      return {
        hits: data.hits as MeiliProduct[],
        totalHits: data.estimatedTotalHits || data.hits.length,
        processingTimeMs: data.processingTimeMs,
      };
    } catch (error) {
      this.logger.error(`Meilisearch query failed for "${query}"`, error);
      return null;
    }
  }

  /**
   * Check if Meilisearch service is active and ready.
   */
  get isEnabled(): boolean {
    return this.isAvailable;
  }
}
