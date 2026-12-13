import { BadRequestException, Body, Controller, Inject, Post } from "@nestjs/common";
import { SearchService } from "./search.service.js";

type SearchBody = {
  query?: unknown;
  limit?: unknown;
};

@Controller("search")
export class SearchController {
  constructor(@Inject(SearchService) private readonly searchService: SearchService) {}

  @Post()
  async search(@Body() body: SearchBody) {
    if (!body || typeof body.query !== "string") {
      throw new BadRequestException("A search query is required.");
    }
    const limit = body.limit === undefined ? 8 : body.limit;
    if (typeof limit !== "number") {
      throw new BadRequestException("Search result limit must be a number.");
    }
    return {
      mode: this.searchService.isHybridSearchConfigured() ? "hybrid" : "keyword",
      results: await this.searchService.search(body.query, limit),
    };
  }
}
