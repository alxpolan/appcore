import http from "./utils/http";
import {
  deliveryStateText,
  toJpegReviewScreenshotFile,
  type ResolvedReviewScreenshotFile,
} from "./asc-review-screenshots";

export interface IapReviewScreenshot {
  id: string;
  fileName: string | null;
  fileSize: number | null;
  assetDeliveryState: string | null;
  imageUrl: string | null;
  width: number | null;
  height: number | null;
}

interface UploadHttp {
  put(url: string, data: any, config?: any): Promise<unknown>;
}

export async function uploadIapReviewScreenshot(
  asc: { client: { post(url: string, body: any): Promise<any>; patch(url: string, body: any): Promise<any> } },
  productDbId: string,
  original: ResolvedReviewScreenshotFile,
  putHttp: UploadHttp = http,
): Promise<string> {
  const file = await toJpegReviewScreenshotFile(original);
  const { data: createResp } = await asc.client.post("/inAppPurchaseAppStoreReviewScreenshots", {
    data: {
      type: "inAppPurchaseAppStoreReviewScreenshots",
      attributes: { fileName: file.fileName, fileSize: file.bytes.length },
      relationships: {
        inAppPurchaseV2: { data: { type: "inAppPurchases", id: productDbId } },
      },
    },
  });

  const screenshotId = createResp.data.id;
  const uploadOps: any[] = createResp.data.attributes?.uploadOperations ?? [];

  for (const op of uploadOps) {
    const chunk = file.bytes.slice(op.offset, op.offset + op.length);

    await putHttp.put(op.url, chunk, {
      headers: Object.fromEntries((op.requestHeaders ?? []).map((h: any) => [h.name, h.value])),
    });
  }

  await asc.client.patch(`/inAppPurchaseAppStoreReviewScreenshots/${screenshotId}`, {
    data: {
      type: "inAppPurchaseAppStoreReviewScreenshots",
      id: screenshotId,
      attributes: { uploaded: true },
    },
  });

  return screenshotId;
}

export function toIapReviewScreenshot(raw: any): IapReviewScreenshot | null {
  if (!raw) return null;

  const attributes = raw.attributes;

  if (!attributes) {
    throw new Error("ASC inAppPurchaseAppStoreReviewScreenshots response missing required attributes");
  }

  if (typeof raw.id !== "string") {
    throw new Error("ASC inAppPurchaseAppStoreReviewScreenshots response missing required id");
  }

  const asset = attributes.imageAsset ?? null;

  return {
    id: raw.id,
    fileName: attributes.fileName ?? null,
    fileSize: attributes.fileSize ?? null,
    assetDeliveryState: deliveryStateText(attributes.assetDeliveryState),
    imageUrl: asset?.templateUrl
      ? asset.templateUrl
          .replace("{w}", String(asset.width ?? 320))
          .replace("{h}", String(asset.height ?? 180))
          .replace("{f}", "png")
      : null,
    width: asset?.width ?? null,
    height: asset?.height ?? null,
  };
}
