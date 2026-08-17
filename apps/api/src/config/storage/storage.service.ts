import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3'
import { Upload } from '@aws-sdk/lib-storage'
import { randomUUID } from 'crypto'
import { extname } from 'path'
import * as sharp from 'sharp'

export interface UploadResult {
  url: string
  thumbnailUrl?: string
  key: string
  thumbnailKey?: string
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name)
  private readonly s3: S3Client
  private readonly bucket: string
  private readonly publicUrl: string

  constructor(private config: ConfigService) {
    this.s3 = new S3Client({
      region: config.get<string>('S3_REGION', 'auto'),
      endpoint: config.get<string>('S3_ENDPOINT'),
      credentials: {
        accessKeyId: config.get<string>('S3_ACCESS_KEY')!,
        secretAccessKey: config.get<string>('S3_SECRET_KEY')!,
      },
      forcePathStyle: true,
    })
    this.bucket = config.get<string>('S3_BUCKET', 'threadsage-media')
    this.publicUrl = config.get<string>(
      'S3_PUBLIC_URL',
      'http://localhost:9000/threadsage-media',
    )
  }

  async upload(
    userId: string,
    file: Express.Multer.File,
  ): Promise<UploadResult> {
    const ext = extname(file.originalname)
    const uuid = randomUUID()
    const key = `media/${userId}/${uuid}${ext}`

    const upload = new Upload({
      client: this.s3,
      params: {
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    })

    await upload.done()

    const result: UploadResult = {
      url: `${this.publicUrl}/${key}`,
      key,
    }

    // Generate thumbnail for images
    if (file.mimetype.startsWith('image/') && file.mimetype !== 'image/gif') {
      try {
        const thumbnailBuffer = await sharp(file.buffer)
          .resize(768, undefined, { withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer()

        const thumbKey = `media/${userId}/thumbnails/${uuid}${ext}`
        await this.s3.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: thumbKey,
            Body: thumbnailBuffer,
            ContentType: 'image/jpeg',
          }),
        )

        result.thumbnailUrl = `${this.publicUrl}/${thumbKey}`
        result.thumbnailKey = thumbKey
      } catch (err) {
        this.logger.warn(`Thumbnail generation failed: ${err.message}`)
      }
    }

    return result
  }

  async delete(key: string): Promise<void> {
    await this.s3.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    )
  }

  async getSignedUrl(key: string): Promise<string> {
    return `${this.publicUrl}/${key}`
  }
}
