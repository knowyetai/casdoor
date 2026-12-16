// Copyright 2021 The Casdoor Authors. All Rights Reserved.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

package object

import (
	"github.com/casdoor/casdoor/util"
	"github.com/xorm-io/core"
)

const (
	builtInBrandImage      = "/img/login-brand.png"
	builtInAliyunSmsName   = "provider_sms_aliyun"
	builtInEmptyFooterHtml = `<style>#footer{display:none}</style>`
)

func ensureBuiltInAuthUx() {
	ensureAliyunSmsProvider()
	applyBuiltInOrganizationAuthUx()
	applyBuiltInApplicationAuthUx()
}

func ensureAliyunSmsProvider() {
	existing, err := GetProvider(util.GetId("admin", builtInAliyunSmsName))
	if err != nil {
		panic(err)
	}
	if existing != nil {
		return
	}

	provider := &Provider{
		Owner:       "admin",
		Name:        builtInAliyunSmsName,
		CreatedTime: util.GetCurrentTime(),
		DisplayName: "阿里云短信",
		Category:    "SMS",
		Type:        "Aliyun SMS",
	}
	_, err = AddProvider(provider)
	if err != nil {
		panic(err)
	}
}

func applyBuiltInOrganizationAuthUx() {
	organization, err := getOrganization("admin", "built-in")
	if err != nil {
		panic(err)
	}
	if organization == nil {
		return
	}

	organization.Languages = []string{"zh"}
	organization.CountryCodes = []string{"CN"}
	organization.Logo = builtInBrandImage

	_, err = ormer.Engine.ID(core.PK{"admin", "built-in"}).Cols("languages", "country_codes", "logo").Update(organization)
	if err != nil {
		panic(err)
	}
}

func builtInSignupItems() []*SignupItem {
	return []*SignupItem{
		{Name: "ID", Visible: false, Required: true, Prompted: false, Rule: "Random"},
		{Name: "Username", Visible: true, Required: true, Prompted: false, Rule: "None", Label: "用户名"},
		{Name: "Phone", Visible: true, Required: true, Prompted: false, Rule: "Normal", Label: "手机号"},
		{Name: "Password", Visible: true, Required: true, Prompted: false, Rule: "None", Label: "密码"},
		{Name: "Confirm password", Visible: true, Required: true, Prompted: false, Rule: "None", Label: "重复密码"},
		{Name: "Display name", Visible: false, Required: false, Prompted: false, Rule: "None"},
		{Name: "Email", Visible: false, Required: false, Prompted: false, Rule: "No verification"},
		{Name: "Agreement", Visible: false, Required: false, Prompted: false, Rule: "None"},
		{Name: "Languages", Visible: false, Required: false, Prompted: false, Rule: "None"},
	}
}

func builtInSigninMethods() []*SigninMethod {
	return []*SigninMethod{
		{Name: "Password", DisplayName: "密码登录", Rule: "All"},
		{Name: "WeChat", DisplayName: "微信登录", Rule: "Login page"},
	}
}

func applyBuiltInApplicationAuthUx() {
	application, err := getApplication("admin", "app-built-in")
	if err != nil {
		panic(err)
	}
	if application == nil {
		return
	}

	application.Logo = builtInBrandImage
	application.HomepageUrl = ""
	application.EnablePassword = true
	application.EnableSignUp = true
	application.FooterHtml = builtInEmptyFooterHtml
	application.FormOffset = 2
	application.FormSideHtml = ""
	application.ThemeData = &ThemeData{
		ThemeType:    "default",
		ColorPrimary: "#4E9CFF",
		BorderRadius: 10,
		IsEnabled:    true,
	}
	application.SigninMethods = builtInSigninMethods()
	application.SignupItems = builtInSignupItems()
	application.Providers = withAliyunSmsProvider(application.Providers)

	_, err = UpdateApplication("admin/app-built-in", application, true, "zh", nil)
	if err != nil {
		panic(err)
	}
}

func withAliyunSmsProvider(providers []*ProviderItem) []*ProviderItem {
	hasSms := false
	hasCaptcha := false
	for _, item := range providers {
		if item == nil {
			continue
		}
		if item.Name == builtInAliyunSmsName {
			hasSms = true
			item.CanSignUp = true
			item.CanSignIn = true
			item.Rule = "All"
		}
		if item.Name == "provider_captcha_default" {
			hasCaptcha = true
			item.Rule = "Always"
		}
	}
	if !hasCaptcha {
		providers = append([]*ProviderItem{{
			Name: "provider_captcha_default", CanSignUp: false, CanSignIn: false, CanUnlink: false, Prompted: false, Rule: "Always",
		}}, providers...)
	}
	if !hasSms {
		providers = append(providers, &ProviderItem{
			Name: builtInAliyunSmsName, CanSignUp: true, CanSignIn: true, CanUnlink: false, Prompted: false, Rule: "All",
		})
	}
	return providers
}
