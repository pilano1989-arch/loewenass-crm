/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import {proxyCrmPin} from "./crm-pin-proxy.mjs";
import {proxyAdminRequest} from "./admin-proxy.mjs";
import {proxyCustomerOffboarding} from './customer-offboarding-proxy.mjs';
import {crmLinksApi} from "./crm-links-api.mjs";
import {consultingDocumentsApi} from "./consulting-documents-api.mjs";
import {consultingDownloadApi} from './consulting-download-api.mjs';
import { fundHistoryApi } from "./fund-history-api";
import {asanaApi} from './asana-api.mjs';
import {onboardingDeleteApi} from './onboarding-delete-api.mjs';
import {onboardingFormsApi} from './onboarding-forms-api.mjs';
import {documentPushApi} from './document-push-api.mjs';
import {processDocumentApi} from './process-document-api.mjs';
import {avdEnquiryApi} from './avd-enquiry-api.mjs';
import {communicationsApi} from './communications-api.mjs';
import {vpExitNoticeApi} from './vp-exit-notice-api.mjs';


interface Env {
  ASSETS?: {fetch(request:Request):Promise<Response>};
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  DOCUMENT_PUSH_VAPID_PUBLIC?:string;
  DOCUMENT_PUSH_VAPID_PRIVATE?:string;
  DOCUMENT_PUSH_WORKER_KEY?:string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}


interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Sites dispatches requests through the Worker. Compiled Vite chunks are
    // not part of vinext's public-file map, so serve them via the asset binding.
    if (url.pathname.startsWith('/assets/') && (request.method === 'GET' || request.method === 'HEAD') && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/api/fund-history") {
      const historyCache = await caches.open("loewenass-fund-history-v42");
      return fundHistoryApi(request, historyCache);
    }

    if (url.pathname === "/api/supabase-config") {
      if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
        return Response.json(
          { error: "Supabase configuration is unavailable." },
          { status: 503, headers: { "cache-control": "no-store" } },
        );
      }

      return Response.json(
        { url: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY },
        { headers: { "cache-control": "no-store" } },
      );
    }

    const communicationsResponse=await communicationsApi(request,env);
    if(communicationsResponse)return communicationsResponse;
    const exitNoticeResponse=await vpExitNoticeApi(request,env);
    if(exitNoticeResponse)return exitNoticeResponse;
    const avdResponse=await avdEnquiryApi(request,env);
    if(avdResponse)return avdResponse;
    const offboardingResponse=await proxyCustomerOffboarding(request,env);
    if(offboardingResponse)return offboardingResponse;
    const pushResponse=await documentPushApi(request,env);
    if(pushResponse)return pushResponse;

    const pinResponse=await proxyCrmPin(request);
    if(pinResponse)return pinResponse;

    const deletionResponse=await onboardingDeleteApi(request,env);
    if(deletionResponse)return deletionResponse;
    const processDocumentResponse=await processDocumentApi(request,env);
    if(processDocumentResponse)return processDocumentResponse;
    const formsResponse=await onboardingFormsApi(request,env);
    if(formsResponse)return formsResponse;
    const asanaResponse=await asanaApi(request,env);
    if(asanaResponse)return asanaResponse;
    const linksResponse=await crmLinksApi(request,env);
    if(linksResponse)return linksResponse;
    const downloadResponse=await consultingDownloadApi(request,env);
    if(downloadResponse)return downloadResponse;
    const consultingResponse=await consultingDocumentsApi(request,env);
    if(consultingResponse)return consultingResponse;

    const adminResponse = await proxyAdminRequest(request, env);
    if (adminResponse) return adminResponse;

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => {
          const assetRequest = new Request(new URL(path, request.url));
          return env.ASSETS ? env.ASSETS.fetch(assetRequest) : handler.fetch(assetRequest, env, ctx);
        },
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    return handler.fetch(request, env, ctx);
  },
};

export default worker;
