import * as React from "react";
import i18next from "i18next";
import {ArrowLeft} from "lucide-react";
import {Link, useNavigate, useParams} from "react-router-dom";
import {Alert, AlertDescription} from "@/components/ui/alert";
import {Loading} from "@/components/common/Loading";
import {AuthLayout} from "@/components/auth/AuthLayout";
import {ForgetPanel} from "@/components/auth/ForgetPanel";
import {authConfig} from "@/auth/Auth";
import * as ApplicationBackend from "@/backend/ApplicationBackend";
import * as Setting from "@/lib/setting";

/** Password recovery: find the account, verify a code, then set a new password. */
export default function ForgetPage() {
  const params = useParams();
  const navigate = useNavigate();
  const applicationName = params.applicationName ?? authConfig.appName;

  const [application, setApplication] = React.useState<any>(undefined);

  React.useEffect(() => {
    ApplicationBackend.getApplication("admin", applicationName)
      .then((res: any) => {
        setApplication(res.status === "ok" ? res.data : null);
      })
      .catch(() => setApplication(null));
  }, [applicationName]);

  if (application === undefined) {
    return <Loading className="min-h-screen" />;
  }

  if (application === null) {
    return (
      <AuthLayout title="重置密码">
        <Alert variant="destructive">
          <AlertDescription>{i18next.t("forget:Unknown forget type")}</AlertDescription>
        </Alert>
      </AuthLayout>
    );
  }

  const signinLink = Setting.getLoginLink(application) || "/login";
  const backToSigninClass = "inline-flex items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline";

  return (
    <AuthLayout
      application={application}
      title="重置密码"
      footer={
        signinLink.startsWith("/") ? (
          <Link to={signinLink} className={backToSigninClass}>
            <ArrowLeft className="h-4 w-4" />
            返回登录
          </Link>
        ) : (
          <a href={signinLink} className={backToSigninClass}>
            <ArrowLeft className="h-4 w-4" />
            返回登录
          </a>
        )
      }
    >
      <ForgetPanel
        application={application}
        onSuccess={() => {
          if (signinLink.startsWith("/")) {
            navigate(signinLink);
          } else {
            Setting.goToLink(signinLink);
          }
        }}
      />
    </AuthLayout>
  );
}
