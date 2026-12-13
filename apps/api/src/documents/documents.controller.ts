import {
  BadRequestException,
  Controller,
  Inject,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { extname, resolve } from "node:path";
import { DocumentsService, ensureUploadDirectory } from "./documents.service.js";
import type { DocumentSummary } from "./document.types.js";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function uploadDirectory(): string {
  const apiDirectory = existsSync(resolve(process.cwd(), "apps/api"))
    ? resolve(process.cwd(), "apps/api")
    : process.cwd();
  return resolve(
    process.env.UPLOAD_DIR ?? resolve(apiDirectory, "../../uploads"),
  );
}

function validateFile(
  _request: Express.Request,
  file: Express.Multer.File,
  callback: (error: Error | null, acceptFile: boolean) => void,
): void {
  const extension = extname(file.originalname).toLowerCase();
  const validPdf = extension === ".pdf" && file.mimetype === "application/pdf";
  const validText = extension === ".txt" && file.mimetype === "text/plain";

  if (!validPdf && !validText) {
    callback(
      new BadRequestException("Only .pdf and .txt files are accepted."),
      false,
    );
    return;
  }
  callback(null, true);
}

@Controller("documents")
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documentsService: DocumentsService) {}

  @Post("upload")
  @UseInterceptors(
    FileInterceptor("file", {
      storage: diskStorage({
        destination: (_request, _file, callback) => {
          ensureUploadDirectory()
            .then(() => callback(null, uploadDirectory()))
            .catch((error: Error) => callback(error, uploadDirectory()));
        },
        filename: (_request, file, callback) => {
          const extension = extname(file.originalname).toLowerCase();
          callback(null, `${randomUUID()}${extension}`);
        },
      }),
      fileFilter: validateFile,
      limits: { fileSize: MAX_FILE_BYTES, files: 1 },
    }),
  )
  async upload(
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<DocumentSummary> {
    if (!file) throw new BadRequestException("Choose a PDF or TXT file to upload.");
    return this.documentsService.saveUpload(file);
  }

  @Get(":id/chunks")
  async listChunks(@Param("id") id: string) {
    return this.documentsService.listChunks(id);
  }

  @Post(":id/reindex")
  async reindex(@Param("id") id: string) {
    return this.documentsService.reindexDocument(id);
  }

  @Delete(":id")
  async remove(@Param("id") id: string) {
    return this.documentsService.deleteDocument(id);
  }

  @Get()
  async list(): Promise<DocumentSummary[]> {
    return this.documentsService.listDocuments();
  }
}
