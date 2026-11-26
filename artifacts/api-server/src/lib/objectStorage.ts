import { randomUUID } from 'crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'stream';
import { File, Storage } from '@google-cloud/storage';

import {
  canAccessObject,
  getObjectAclPolicy,
  ObjectAclPolicy,
  ObjectPermission,
  setObjectAclPolicy,
} from './objectAcl';

const REPLIT_SIDECAR_ENDPOINT = 'http://127.0.0.1:1106';
const LOCAL_UPLOAD_PATH = '/api/storage/local-upload/';
const MAX_LOCAL_UPLOAD_BYTES = 20 * 1024 * 1024;

export interface StoredObjectFile {
  getMetadata(): Promise<[{ size: number; contentType: string }]>;
  download(): Promise<[Buffer]>;
  createReadStream(): Readable;
}

export const objectStorageClient = new Storage({
  credentials: {
    audience: 'replit',
    subject_token_type: 'access_token',
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: 'external_account',
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: {
        type: 'json',
        subject_token_field_name: 'access_token',
      },
    },
    universe_domain: 'googleapis.com',
  },
  projectId: '',
});

export class ObjectNotFoundError extends Error {
  constructor() {
    super('Object not found');
    this.name = 'ObjectNotFoundError';
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

export class ObjectStorageService {
  constructor() {}

  isLocalStorageEnabled(): boolean {
    return Boolean(process.env.LOCAL_OBJECT_STORAGE_DIR);
  }

  private getLocalObjectPath(objectPath: string): string {
    if (!objectPath.startsWith('/objects/')) {
      throw new ObjectNotFoundError();
    }

    const objectName = objectPath.slice('/objects/'.length);
    const segments = objectName.split('/');
    if (
      !objectName ||
      segments.some(
        (segment) => !segment || segment === '.' || segment === '..',
      )
    ) {
      throw new ObjectNotFoundError();
    }

    const root = path.resolve(
      process.cwd(),
      process.env.LOCAL_OBJECT_STORAGE_DIR!,
    );
    const resolved = path.resolve(root, ...segments);
    const relative = path.relative(root, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new ObjectNotFoundError();
    }
    return resolved;
  }

  async writeLocalUpload(
    objectPath: string,
    contents: Buffer,
    contentType: string,
  ): Promise<void> {
    if (!this.isLocalStorageEnabled()) {
      throw new Error('Local object storage is not enabled.');
    }
    if (contents.length > MAX_LOCAL_UPLOAD_BYTES) {
      throw new Error('Uploaded file exceeds the 20 MB storage limit.');
    }

    const destination = this.getLocalObjectPath(objectPath);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, contents, { flag: 'wx' });
    await writeFile(`${destination}.content-type`, contentType, { flag: 'wx' });
  }

  getPublicObjectSearchPaths(): Array<string> {
    const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || '';
    const paths = Array.from(
      new Set(
        pathsStr
          .split(',')
          .map((path) => path.trim())
          .filter((path) => path.length > 0),
      ),
    );
    if (paths.length === 0) {
      throw new Error(
        "PUBLIC_OBJECT_SEARCH_PATHS not set. Create a bucket in 'Object Storage' " +
          'tool and set PUBLIC_OBJECT_SEARCH_PATHS env var (comma-separated paths).',
      );
    }
    return paths;
  }

  getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR || '';
    if (!dir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          'tool and set PRIVATE_OBJECT_DIR env var.',
      );
    }
    return dir;
  }

  async searchPublicObject(filePath: string): Promise<File | null> {
    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const fullPath = `${searchPath}/${filePath}`;

      const { bucketName, objectName } = parseObjectPath(fullPath);
      const bucket = objectStorageClient.bucket(bucketName);
      const file = bucket.file(objectName);

      const [exists] = await file.exists();
      if (exists) {
        return file;
      }
    }

    return null;
  }

  async downloadObject(
    file: File,
    cacheTtlSec: number = 3600,
  ): Promise<Response> {
    const [metadata] = await file.getMetadata();
    const aclPolicy = await getObjectAclPolicy(file);
    const isPublic = aclPolicy?.visibility === 'public';

    const nodeStream = file.createReadStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    const headers: Record<string, string> = {
      'Content-Type':
        (metadata.contentType as string) || 'application/octet-stream',
      'Cache-Control': `${isPublic ? 'public' : 'private'}, max-age=${cacheTtlSec}`,
    };
    if (metadata.size) {
      headers['Content-Length'] = String(metadata.size);
    }

    return new Response(webStream, { headers });
  }

  async getObjectEntityUploadURL(): Promise<string> {
    if (this.isLocalStorageEnabled()) {
      const appOrigin = process.env.LOCAL_APP_ORIGIN;
      if (!appOrigin) {
        throw new Error(
          'LOCAL_APP_ORIGIN must be set when local object storage is enabled.',
        );
      }
      return new URL(
        `${LOCAL_UPLOAD_PATH}${randomUUID()}`,
        appOrigin,
      ).toString();
    }

    const privateObjectDir = this.getPrivateObjectDir();
    if (!privateObjectDir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          'tool and set PRIVATE_OBJECT_DIR env var.',
      );
    }

    const objectId = randomUUID();
    const fullPath = `${privateObjectDir}/uploads/${objectId}`;

    const { bucketName, objectName } = parseObjectPath(fullPath);

    return signObjectURL({
      bucketName,
      objectName,
      method: 'PUT',
      ttlSec: 900,
    });
  }

  async deleteObjectEntity(objectPath: string): Promise<void> {
    if (this.isLocalStorageEnabled()) {
      const localPath = this.getLocalObjectPath(objectPath);
      await Promise.allSettled([
        unlink(localPath),
        unlink(`${localPath}.content-type`),
      ]);
      return;
    }
    const objectFile = await this.getCloudObjectEntityFile(objectPath);
    await objectFile.delete({ ignoreNotFound: true });
  }

  async getObjectEntityFile(objectPath: string): Promise<StoredObjectFile> {
    if (this.isLocalStorageEnabled()) {
      const localPath = this.getLocalObjectPath(objectPath);
      let metadata;
      try {
        metadata = await stat(localPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new ObjectNotFoundError();
        }
        throw error;
      }
      const contentType = await readFile(`${localPath}.content-type`, 'utf8');
      return {
        getMetadata: async () => [{ size: metadata.size, contentType }],
        download: async () => [await readFile(localPath)],
        createReadStream: () => createReadStream(localPath),
      };
    }

    const objectFile = await this.getCloudObjectEntityFile(objectPath);
    return {
      getMetadata: async () => {
        const [metadata] = await objectFile.getMetadata();
        return [
          {
            size: Number(metadata.size ?? 0),
            contentType: metadata.contentType ?? 'application/octet-stream',
          },
        ];
      },
      download: async () => {
        const [contents] = await objectFile.download();
        return [contents];
      },
      createReadStream: () => objectFile.createReadStream(),
    };
  }

  private async getCloudObjectEntityFile(objectPath: string): Promise<File> {
    if (!objectPath.startsWith('/objects/')) {
      throw new ObjectNotFoundError();
    }

    const parts = objectPath.slice(1).split('/');
    if (parts.length < 2) {
      throw new ObjectNotFoundError();
    }

    const entityId = parts.slice(1).join('/');
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith('/')) {
      entityDir = `${entityDir}/`;
    }
    const objectEntityPath = `${entityDir}${entityId}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const objectFile = bucket.file(objectName);
    const [exists] = await objectFile.exists();
    if (!exists) {
      throw new ObjectNotFoundError();
    }
    return objectFile;
  }

  normalizeObjectEntityPath(rawPath: string): string {
    if (this.isLocalStorageEnabled()) {
      const uploadPath = rawPath.startsWith(LOCAL_UPLOAD_PATH)
        ? rawPath
        : rawPath.startsWith('http://') || rawPath.startsWith('https://')
          ? new URL(rawPath).pathname
          : rawPath;
      if (uploadPath.startsWith(LOCAL_UPLOAD_PATH)) {
        const id = uploadPath.slice(LOCAL_UPLOAD_PATH.length);
        if (!/^[\da-f-]{36}$/i.test(id)) {
          throw new Error('Invalid local upload URL.');
        }
        return `/objects/uploads/${id}`;
      }
    }

    if (!rawPath.startsWith('https://storage.googleapis.com/')) {
      return rawPath;
    }

    const url = new URL(rawPath);
    const rawObjectPath = url.pathname;

    let objectEntityDir = this.getPrivateObjectDir();
    if (!objectEntityDir.endsWith('/')) {
      objectEntityDir = `${objectEntityDir}/`;
    }

    if (!rawObjectPath.startsWith(objectEntityDir)) {
      return rawObjectPath;
    }

    const entityId = rawObjectPath.slice(objectEntityDir.length);
    return `/objects/${entityId}`;
  }

  async trySetObjectEntityAclPolicy(
    rawPath: string,
    aclPolicy: ObjectAclPolicy,
  ): Promise<string> {
    const normalizedPath = this.normalizeObjectEntityPath(rawPath);
    if (!normalizedPath.startsWith('/')) {
      return normalizedPath;
    }

    if (this.isLocalStorageEnabled()) {
      return normalizedPath;
    }

    const objectFile = await this.getCloudObjectEntityFile(normalizedPath);
    await setObjectAclPolicy(objectFile, aclPolicy);
    return normalizedPath;
  }

  async canAccessObjectEntity({
    userId,
    objectFile,
    requestedPermission,
  }: {
    userId?: string;
    objectFile: File;
    requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({
      userId,
      objectFile,
      requestedPermission: requestedPermission ?? ObjectPermission.READ,
    });
  }
}

function parseObjectPath(path: string): {
  bucketName: string;
  objectName: string;
} {
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }
  const pathParts = path.split('/');
  if (pathParts.length < 3) {
    throw new Error('Invalid path: must contain at least a bucket name');
  }

  const bucketName = pathParts[1];
  const objectName = pathParts.slice(2).join('/');

  return {
    bucketName,
    objectName,
  };
}

async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec,
}: {
  bucketName: string;
  objectName: string;
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD';
  ttlSec: number;
}): Promise<string> {
  const request = {
    bucket_name: bucketName,
    object_name: objectName,
    method,
    expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
  };
  const response = await fetch(
    `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Failed to sign object URL, errorcode: ${response.status}, ` +
        `make sure you're running on Replit`,
    );
  }

  const payload: unknown = await response.json();
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('signed_url' in payload) ||
    typeof payload.signed_url !== 'string'
  ) {
    throw new Error('Object storage returned an invalid signed URL response');
  }
  return payload.signed_url;
}
