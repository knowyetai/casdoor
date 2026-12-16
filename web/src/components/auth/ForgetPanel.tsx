import * as React from "react";
import i18next from "i18next";
import {Check} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {PasswordInput} from "@/components/common/PasswordInput";
import {Label} from "@/components/ui/label";
import {SendCodeInput} from "@/components/auth/SendCodeInput";
import {CountryCodeSelect} from "@/components/common/CountryCodeSelect";
import {PasswordRequirements, checkPasswordComplexity} from "@/lib/password-checker";
import * as Obfuscator from "@/auth/Obfuscator";
import * as AuthBackend from "@/backend/AuthBackend";
import * as UserBackend from "@/backend/UserBackend";
import * as Setting from "@/lib/setting";
import {cn} from "@/lib/utils";

type Step = "account" | "verify" | "password";

const STEPS: {key: Step; label: string; hint: string}[] = [
  {key: "account", label: "填写手机号", hint: "请输入账号绑定的手机号"},
  {key: "verify", label: "验证身份", hint: "验证码 5 分钟内有效"},
  {key: "password", label: "设置新密码", hint: "设置完成后请使用新密码登录"},
];

function ForgetSteps({step}: {step: Step}) {
  const current = STEPS.findIndex((item) => item.key === step);
  return (
    <ol className="mb-8 grid grid-cols-3 gap-2">
      {STEPS.map((item, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={item.key} className="flex flex-col items-center gap-2 text-center">
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium",
                done || active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </span>
            <span className={cn("text-xs", active ? "font-medium text-foreground" : "text-muted-foreground")}>
              {item.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Phone-code password reset, used by the login drawer and the standalone /forget page. */
export function ForgetPanel({
  application,
  onSuccess,
}: {
  application: any;
  onSuccess?: () => void;
}) {
  const queryParams = React.useMemo(() => new URLSearchParams(window.location.search), []);
  const linkCode = queryParams.get("code") ?? "";

  const [step, setStep] = React.useState<Step>(linkCode ? "password" : "account");
  const [username, setUsername] = React.useState(queryParams.get("username") ?? "");
  const [account, setAccount] = React.useState(queryParams.get("username") ?? "");
  const [dest, setDest] = React.useState({email: "", phone: "", countryCode: ""});
  const [method, setMethod] = React.useState<"email" | "phone">("phone");
  const [code, setCode] = React.useState(linkCode);
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [passwordFocused, setPasswordFocused] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [countryCode, setCountryCode] = React.useState(
    application?.organizationObj?.countryCodes?.[0] || "CN",
  );

  const hasSms = application?.providers?.some((providerItem: any) => providerItem?.provider?.category === "SMS" &&
    ["forget", "", "All", "all", "None"].includes(providerItem.rule)) ?? false;

  const findAccount = () => {
    setLoading(true);
    AuthBackend.getEmailAndPhone(application.organization, username)
      .then((res: any) => {
        if (res.status !== "ok") {
          Setting.showMessage("error", res.msg);
          return;
        }
        const phone = hasSms ? (res.data?.phone ?? "") : "";
        if (!phone) {
          Setting.showMessage("error", i18next.t("forget:Please use the phone number bound to this account"));
          return;
        }
        setAccount(res.data?.name ?? username);
        setDest({email: "", phone, countryCode: res.data?.countryCode || countryCode || "CN"});
        setMethod("phone");
        setStep("verify");
      })
      .finally(() => setLoading(false));
  };

  const verifyCode = () => {
    setLoading(true);
    UserBackend.verifyCode({
      application: application.name,
      organization: application.organization,
      username: dest.phone,
      name: account,
      code,
      type: "login",
      countryCode: dest.countryCode,
    })
      .then((res: any) => {
        if (res.status === "ok") {
          setStep("password");
        } else {
          Setting.showMessage("error", res.msg);
        }
      })
      .finally(() => setLoading(false));
  };

  const resetPassword = async() => {
    const complexityError = checkPasswordComplexity(password, application.organizationObj?.passwordOptions);
    if (complexityError !== "") {
      Setting.showMessage("error", complexityError);
      return;
    }
    if (password !== confirm) {
      Setting.showMessage("error", i18next.t("signup:Your confirmed password is inconsistent with the password!"));
      return;
    }

    setLoading(true);
    if (linkCode) {
      const verifyRes: any = await UserBackend.verifyCode({
        application: application.name,
        organization: application.organization,
        username: queryParams.get("dest") ?? "",
        name: account,
        code: linkCode,
        type: "login",
      });
      if (verifyRes.status !== "ok") {
        Setting.showMessage("error", verifyRes.msg);
        setLoading(false);
        return;
      }
    }

    const organization = application.organizationObj;
    let newPassword = password;
    if (organization?.passwordObfuscatorType && organization.passwordObfuscatorType !== "Plain") {
      const [cipher, errorMessage] = Obfuscator.encryptByPasswordObfuscator(
        organization.passwordObfuscatorType,
        organization.passwordObfuscatorKey,
        password,
      );
      if (errorMessage.length > 0) {
        Setting.showMessage("error", errorMessage);
        setLoading(false);
        return;
      }
      newPassword = cipher;
    }

    UserBackend.setPassword(application.organization, account, "", newPassword, code)
      .then((res: any) => {
        if (res.status === "ok") {
          Setting.showMessage("success", i18next.t("user:Password set successfully"));
          onSuccess?.();
        } else {
          Setting.showMessage("error", res.msg);
        }
      })
      .finally(() => setLoading(false));
  };

  const hint = STEPS.find((item) => item.key === step)?.hint;

  return (
    <div>
      {linkCode ? null : <ForgetSteps step={step} />}
      {hint ? <p className="mb-6 text-center text-sm text-muted-foreground">{hint}</p> : null}

      {step === "account" ? (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            findAccount();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="forget-phone">手机号</Label>
            <div className="flex gap-2">
              <div className="w-28 max-w-[40%] shrink-0">
                <CountryCodeSelect
                  className="px-2"
                  value={countryCode}
                  onChange={setCountryCode}
                  countryCodes={application.organizationObj?.countryCodes}
                />
              </div>
              <Input
                id="forget-phone"
                className="min-w-0 flex-1"
                autoFocus
                autoComplete="tel"
                placeholder="请输入手机号"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" className="w-full" loading={loading}>下一步</Button>
        </form>
      ) : step === "verify" ? (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            verifyCode();
          }}
        >
          {dest.email && dest.phone ? (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              {(["email", "phone"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMethod(option)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    method === option ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option === "email" ? "邮箱" : "手机号"}
                </button>
              ))}
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">
            验证码将发送至 {method === "email" ? dest.email : dest.phone}
          </p>
          <div className="space-y-2">
            <Label>验证码</Label>
            <SendCodeInput
              value={code}
              onChange={setCode}
              method="forget"
              destType={method}
              dest={method === "email" ? dest.email : dest.phone}
              countryCode={dest.countryCode}
              application={application}
              applicationId={Setting.getApplicationName(application)}
              checkUser={account}
            />
          </div>
          <Button type="submit" className="w-full" loading={loading}>下一步</Button>
          <button type="button" className="w-full text-sm text-muted-foreground hover:text-foreground" onClick={() => setStep("account")}>
            返回上一步
          </button>
        </form>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            resetPassword();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="newPassword">新密码</Label>
            <PasswordInput
              id="newPassword"
              autoFocus
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={() => setPasswordFocused(true)}
            />
            {passwordFocused ? (
              <PasswordRequirements options={application.organizationObj?.passwordOptions} password={password} />
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">重复密码</Label>
            <PasswordInput
              id="confirmPassword"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" loading={loading}>修改密码</Button>
          {linkCode ? null : (
            <button type="button" className="w-full text-sm text-muted-foreground hover:text-foreground" onClick={() => setStep("verify")}>
              返回上一步
            </button>
          )}
        </form>
      )}
    </div>
  );
}
