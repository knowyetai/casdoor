// Copyright 2026 The Casdoor Authors. All Rights Reserved.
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
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/xorm-io/xorm"
)

func TestDynamicMCPClientAdmission(t *testing.T) {
	for _, tc := range []struct {
		name    string
		app     *Application
		allowed bool
	}{
		{"deleted", nil, false},
		{"dynamic", &Application{RegistrationAccessToken: "registration", Organization: "mcp-local", Type: "MCP", GrantTypes: []string{"authorization_code"}}, true},
		{"static", &Application{Organization: "mcp-local", Type: "MCP", GrantTypes: []string{"authorization_code"}}, false},
		{"disabled", &Application{RegistrationAccessToken: "registration", Organization: "mcp-local", Type: "MCP", GrantTypes: []string{"authorization_code"}, DisableSignin: true}, false},
		{"wrong type", &Application{RegistrationAccessToken: "registration", Organization: "mcp-local", Type: "Web", GrantTypes: []string{"authorization_code"}}, false},
		{"no authorization code", &Application{RegistrationAccessToken: "registration", Organization: "mcp-local", Type: "MCP", GrantTypes: []string{"client_credentials"}}, false},
		{"no organization", &Application{RegistrationAccessToken: "registration", Type: "MCP", GrantTypes: []string{"authorization_code"}}, false},
	} {
		t.Run(tc.name, func(t *testing.T) { assert.Equal(t, tc.allowed, tc.app.IsDynamicMCPClient()) })
	}
}

func setupDynamicClientDB(t *testing.T) *xorm.Engine {
	t.Helper()
	db, err := xorm.NewEngine("sqlite", ":memory:")
	require.NoError(t, err)
	db.SetMaxOpenConns(1)
	previous := ormer
	ormer = &Ormer{Engine: db}
	t.Cleanup(func() { ormer = previous; _ = db.Close() })
	require.NoError(t, db.Sync2(new(Application), new(Organization), new(Provider)))
	return db
}

func TestDynamicClientTokenLifetimes(t *testing.T) {
	db := setupDynamicClientDB(t)
	org := &Organization{Owner: "admin", Name: "org", DcrPolicy: "open", DefaultApplication: "default"}
	defaultApp := &Application{
		Owner: "admin", Name: "default", Organization: org.Name, ClientId: "default",
		ExpireInHours: 2, RefreshExpireInHours: 720, CookieExpireInHours: 24,
	}
	_, err := db.Insert(org, defaultApp)
	require.NoError(t, err)

	register := func() *Application {
		t.Helper()
		result, denial, err := RegisterDynamicClient(&DynamicClientRegistrationRequest{
			ClientName: "MCP client", RedirectUris: []string{"https://client.test/callback"},
			GrantTypes: []string{"authorization_code", "refresh_token"},
		}, org.Name, "https://login.test/api/oauth/register")
		require.NoError(t, err)
		require.Nil(t, denial)
		require.NotNil(t, result)
		app, err := GetApplicationByClientId(result.ClientId)
		require.NoError(t, err)
		require.NotNil(t, app)
		return app
	}

	first := register()
	assert.Equal(t, 2.0, first.ExpireInHours)
	assert.Equal(t, 720.0, first.RefreshExpireInHours)
	assert.Equal(t, int64(720), first.CookieExpireInHours)

	_, err = db.Where("client_id = ?", defaultApp.ClientId).Cols("expire_in_hours", "refresh_expire_in_hours").
		Update(&Application{ExpireInHours: 0.5, RefreshExpireInHours: 0})
	require.NoError(t, err)
	second := register()
	assert.Equal(t, 0.5, second.ExpireInHours)
	assert.Zero(t, second.RefreshExpireInHours)

	unchanged, err := GetApplicationByClientId(first.ClientId)
	require.NoError(t, err)
	require.NotNil(t, unchanged)
	assert.Equal(t, 2.0, unchanged.ExpireInHours)
	assert.Equal(t, 720.0, unchanged.RefreshExpireInHours)
}

func TestDynamicClientConsent(t *testing.T) {
	db := setupDynamicClientDB(t)
	organization := &Organization{Owner: "admin", Name: "knowyet", DcrPolicy: "open", DefaultApplication: "default", DefaultTokenFormat: "JWT"}
	defaultApp := &Application{
		Owner: "admin", Name: "default", Organization: "knowyet", ClientId: "default", EnableAutoSignin: true,
		CustomScopes: []*ScopeDescription{{Scope: "system.login", DisplayName: "Knowledge consultation", Description: "Consult the selected knowledge base"}},
	}
	_, err := db.Insert(organization, defaultApp, &Organization{Owner: "admin", Name: "built-in", DcrPolicy: "open"}, &Organization{Owner: "admin", Name: "other", DcrPolicy: "open"})
	require.NoError(t, err)
	registration, denial, err := RegisterDynamicClient(&DynamicClientRegistrationRequest{
		ClientName: "MCP client", RedirectUris: []string{"https://client.test/callback"}, Scope: "system.login",
	}, "", "https://login.test/api/oauth/register")
	require.NoError(t, err)
	require.Nil(t, denial)
	app, err := GetApplicationByClientId(registration.ClientId)
	require.NoError(t, err)
	require.NotNil(t, app)
	assert.True(t, app.EnableAutoSignin)
	assert.Equal(t, "knowyet", app.Organization)
	assert.Equal(t, defaultApp.CustomScopes, app.CustomScopes)
	assert.Equal(t, "OAuth", app.Type)
	for _, organization := range []string{"built-in", "other"} {
		t.Run("organization "+organization, func(t *testing.T) {
			result, denial, err := RegisterDynamicClient(&DynamicClientRegistrationRequest{RedirectUris: []string{"https://client.test/callback"}}, organization, "https://login.test/api/oauth/register")
			require.NoError(t, err)
			require.Nil(t, denial)
			registered, err := GetApplicationByClientId(result.ClientId)
			require.NoError(t, err)
			require.NotNil(t, registered)
			assert.Equal(t, organization, registered.Organization)
			assert.Equal(t, 168.0, registered.ExpireInHours)
			assert.Equal(t, 168.0, registered.RefreshExpireInHours)
		})
	}
	_, err = db.Insert(&Organization{Owner: "admin", Name: "disabled", DcrPolicy: "disabled"})
	require.NoError(t, err)
	for _, organization := range []string{"disabled", "missing"} {
		result, denial, err := RegisterDynamicClient(&DynamicClientRegistrationRequest{RedirectUris: app.RedirectUris}, organization, "https://login.test/api/oauth/register")
		require.NoError(t, err)
		require.NotNil(t, denial)
		assert.Nil(t, result)
	}
	for _, tc := range []struct {
		name                         string
		grants, responses, redirects []string
		allowed                      bool
	}{
		{"authorization code", []string{"authorization_code", "refresh_token"}, []string{"code"}, app.RedirectUris, true},
		{"client credentials", []string{"client_credentials"}, nil, nil, true},
		{"token exchange", []string{"urn:ietf:params:oauth:grant-type:token-exchange"}, nil, nil, true},
		{"password", []string{"password", "refresh_token"}, nil, nil, true},
		{"implicit", []string{"implicit"}, []string{"token"}, app.RedirectUris, true},
		{"unknown grant", []string{"unknown"}, nil, nil, false},
		{"inconsistent response", []string{"client_credentials"}, []string{"code"}, app.RedirectUris, false},
		{"missing redirect", []string{"authorization_code"}, []string{"code"}, nil, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := &DynamicClientRegistrationRequest{GrantTypes: tc.grants, ResponseTypes: tc.responses, RedirectUris: tc.redirects}
			result, denial, err := RegisterDynamicClient(request, "knowyet", "https://login.test/api/oauth/register")
			require.NoError(t, err)
			if !tc.allowed {
				require.NotNil(t, denial)
				assert.Nil(t, result)
				_, denial, err = UpdateDynamicClient(app, request)
				require.NoError(t, err)
				require.NotNil(t, denial)
				return
			}
			require.Nil(t, denial)
			require.NotNil(t, result)
			assert.Equal(t, tc.grants, result.GrantTypes)
			registered, err := GetApplicationByClientId(result.ClientId)
			require.NoError(t, err)
			updated, denial, err := UpdateDynamicClient(registered, request)
			require.NoError(t, err)
			require.Nil(t, denial)
			assert.Equal(t, tc.grants, updated.GrantTypes)
		})
	}
	user := &User{Owner: "knowyet", Name: "alice"}
	required, err := CheckConsentRequired(user, app, "system.login")
	require.NoError(t, err)
	assert.True(t, required)
	user.ApplicationScopes = []ConsentRecord{{Application: app.GetId(), GrantedScopes: []string{"system.login"}}}
	required, err = CheckConsentRequired(user, app, "system.login")
	require.NoError(t, err)
	assert.False(t, required)
	app.CustomScopes = nil
	required, err = CheckConsentRequired(user, app, "openid")
	require.NoError(t, err)
	assert.False(t, required)
}
