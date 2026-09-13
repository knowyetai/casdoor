import * as React from "react";
import i18next from "i18next";
import {QRCodeSVG} from "qrcode.react";
import * as AuthBackend from "@/backend/AuthBackend";
import * as Util from "@/auth/Util";
import {cn} from "@/lib/utils";

/**
 * The WeChat QR panel of the sign-in page, ported from
 * web/src/auth/WeChatLoginPanel.js: it fetches a QR code for the application's
 * WeChat provider and polls the scan event once a second.
 */
export function WeChatLoginPanel({application, compact}: {application: any; compact?: boolean}) {
  const [qrCode, setQrCode] = React.useState<string | null>(null);
  const [expired, setExpired] = React.useState(false);
  const [nonce, setNonce] = React.useState(0);

  const providerItem = (application?.providers ?? []).find((item: any) => item.provider?.type === "WeChat");
  const size = compact ? 168 : 200;

  React.useEffect(() => {
    if (!providerItem) {
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    setQrCode(null);
    setExpired(false);

    AuthBackend.getWechatQRCode(`${providerItem.provider.owner}/${providerItem.provider.name}`)
      .then((res: any) => {
        if (cancelled) {
          return;
        }
        if (res.status === "ok" && res.data) {
          setQrCode(res.data);
          timer = window.setInterval(() => {
            Util.getEvent(application, providerItem.provider, res.data2, "signup");
          }, 1000);
        } else {
          setExpired(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExpired(true);
        }
      });

    return () => {
      cancelled = true;
      if (timer !== undefined) {
        window.clearInterval(timer);
      }
    };
  }, [providerItem, application, nonce]);

  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-sm text-muted-foreground">微信扫码登录</p>
      {providerItem && qrCode && !expired ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-2">
          <QRCodeSVG value={qrCode} size={size} />
        </div>
      ) : (
        <div
          className={cn(
            "flex items-center justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50",
            expired && providerItem ? "opacity-40" : null,
          )}
          style={{width: size + 16, height: size + 16}}
        >
          <span className="px-3 text-center text-xs leading-5 text-muted-foreground">
            {providerItem ? (expired ? "二维码已失效" : "正在生成…") : "即将开通"}
          </span>
        </div>
      )}
      {providerItem ? (
        <button
          type="button"
          className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          onClick={() => setNonce((n) => n + 1)}
        >
          {i18next.t("general:Refresh")}
        </button>
      ) : null}
    </div>
  );
}
