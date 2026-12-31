import { createRouter, createWebHistory } from "vue-router";
import locale from "@/locale";
import Api from "#core/api";
import Events from "#core/events";
import result from "#core/result";
import Mutex from "#core/threads/mutex";
import Uuid from "#core/uuid";
import Theme from "#src/app/theme";
import User from "#src/app/user";
import Notifications from "#vue/app/notifications";
import Settings from "#vue/app/settings";
import config from "#vue/config";
import * as utils from "#vue/utils";

const API_TOKEN_KEY = "apiToken",
    GOOGLE_FEDCM_CONFIG_URL = "https://accounts.google.com/gsi/fedcm.json";

export default class VueApp extends Events {
    #initialized;
    #deviceReady = false;
    #router;
    #theme;
    #notifications;
    #api;
    #viewport;
    #user;
    #settings = new Settings( this );
    #authorizationMutex = new Mutex();
    #accessDeniedMutex = new Mutex();
    #oauthWindow;
    #signingOut;

    // properties
    get isCordova () {
        return !!globalThis.cordova;
    }

    get isDeviceReady () {
        return this.#deviceReady;
    }

    get utils () {
        return utils;
    }

    get config () {
        return config;
    }

    get locale () {
        return locale;
    }

    get viewport () {
        return this.#viewport;
    }

    get router () {
        if ( !this.#router ) {
            this.#router = this._createRouter();
        }

        return this.#router;
    }

    get theme () {
        return this.#theme;
    }

    get notifications () {
        return this.#notifications;
    }

    get api () {
        return this.#api;
    }

    get user () {
        return this.#user;
    }

    get settings () {
        return this.#settings;
    }

    get isAuthenticated () {
        return Boolean( this.#user );
    }

    // public
    async init () {
        if ( this.#initialized ) throw new Error( "App is already initialized" );

        this.#initialized = true;

        this.#router = this._createRouter();

        // theme
        this.#theme = new Theme( this );

        // notifications
        this.#notifications = new Notifications( this );
    }

    async start ( selector ) {
        const { "default": Viewport } = await import( /* webpackChunkName: "viewport", webpackPreload: true */ "#vue/app/viewport" );

        // create viewport
        this.#viewport = new Viewport( this );
        await this.#viewport.init();

        // wait for device ready under cordova
        if ( this.isCordova ) {
            await new Promise( resolve => {
                return document.addEventListener( "deviceready", resolve, {
                    "once": true,
                    "capture": true,
                } );
            } );
        }

        this._onDeviceReady();

        // init api
        if ( config.apiUrl ) {
            this.#api = new Api( config.apiUrl, {
                "locale": locale.id,
                "token": this.telegram?.token || globalThis.localStorage.getItem( API_TOKEN_KEY ),
                "onAuthorization": this.#onAuthorization.bind( this ),
            } );
        }

        this.#settings.setTitle( config.title );

        return this.#viewport.mount( selector );
    }

    async initSession () {
        while ( true ) {
            const res = await this.#api.call( "session/init-session", {
                "locale": this.locale.isDefined
                    ? this.locale.id
                    : null,
                "locales": this.locale.locales,
                "defaultLocale": this.locale.locales.defaultLocale,
                "forceLocale": this.locale.forceLocale,
                "detectLocaleByClientIpAddress": this.config.detectLocaleByClientIpAddress,
            } );

            // context is disabled or deleted
            if ( res.status === -32_813 || res.status === -32_815 ) {
                await this.#signOut( { res, "showAlert": true } );
            }

            // connected
            else if ( res.ok ) {
                this.#settings.setBackendSettings( res.data.settings );

                // create user
                if ( res.data.user ) {
                    this.#user = new User( this, res.data.user, res.data.permissions );
                }

                // update locale
                await this.locale.init( this, {
                    "locales": this.#settings.locales,
                    "backendLocale": res.data.locale,
                } );

                break;
            }

            // connection error
            else {
                await this._onConnectionError( res );
            }
        }

        this.#api.on( "sessionDisable", this.#signOut.bind( this, { "showAlert": true } ) );
        this.#api.on( "sessionDelete", this.#signOut.bind( this, { "showAlert": true } ) );
        this.#api.on( "sessionReload", this.reload.bind( this ) );
        this.#api.on( "accessDenied", this.#onAccessDenied.bind( this ) );

        if ( this.isAuthenticated ) {
            this.#api.on( "connect", () => this.#api.call( "session/check-authentication" ) );
        }

        this.#notifications.init();
    }

    async reload ( url ) {
        if ( url ) {
            globalThis.location.href = new URL( url, globalThis.location.href );
        }
        else {
            globalThis.location.reload();
        }

        return new Promise( resolve => {} );
    }

    async authorize ( options, { emailHint = true, doAuthorization = true } = {} ) {

        // oauth
        if ( options.oauthProvider ) {
            const res = await this.#oauth( options.oauthProvider, emailHint
                ? this.user?.email
                : null );

            if ( !res.ok ) return res;

            options = res.data;
        }

        if ( !doAuthorization ) {
            return result( 200, options );
        }
        else {
            return this.#api.call( "session/authorize", options );
        }
    }

    async signIn ( credentials ) {

        // oauth
        if ( credentials.oauthProvider ) {
            const res = await this.#oauth( credentials.oauthProvider );

            if ( !res.ok ) return res;

            credentials = res.data;
        }

        const res = await this.#api.call( "session/sign-in", credentials );

        if ( res.data?.token ) {

            // drop push notifications token on auth change
            await this.#notifications.disablePushNotifications( false );

            // store api token
            globalThis.localStorage.setItem( API_TOKEN_KEY, res.data.token );

            // reload
            await this.reload();
        }
        else {
            return res;
        }
    }

    async signOut () {
        this.#signOut( { "doSignout": true } );
    }

    async signUp ( email, fields ) {

        // oauth
        if ( email.oauthProvider ) {
            const res = await this.#oauth( email.oauthProvider );

            if ( !res.ok ) return res;

            email = res.data;
        }

        fields = { "locale": this.locale.id, ...fields };

        const res = await this.#api.call( "session/sign-up", email, fields );

        // signed up and signed in
        if ( res.data?.token ) {

            // drop push notifications token on auth change
            await this.#notifications.disablePushNotifications( false );

            // store api token
            globalThis.localStorage.setItem( API_TOKEN_KEY, res.data.token );

            // reload
            await this.reload();
        }
        else {
            return res;
        }
    }

    getBadgeNumber () {
        return globalThis.FirebasePlugin?.getBadgeNumber();
    }

    setBadgeNumber ( number ) {
        globalThis.FirebasePlugin?.setBadgeNumber( number || 0 );
    }

    clearBadgeNumber () {
        globalThis.FirebasePlugin?.setBadgeNumber( 0 );
    }

    clearAllNotifications () {
        globalThis.FirebasePlugin?.clearAllNotifications();
    }

    mask () {
        this.#viewport?.mask();
    }

    unmask () {
        this.#viewport?.unmask();
    }

    // protected
    _createRouter () {
        const router = createRouter( {
            "history": createWebHistory(),
            "routes": [],
        } );

        router.beforeEach( async to => {

            // private
            if ( to.meta.private ) {

                // authenticated
                if ( this.isAuthenticated ) {
                    return true;
                }

                // not authenticated
                else {
                    const authenticated = await this._onAuthentication();

                    if ( authenticated ) {
                        return true;
                    }
                    else {
                        return "/";
                    }
                }
            }

            // public
            else {
                if ( to.meta.redirectIfAuthenticated ) {
                    return to.meta.redirectIfAuthenticated;
                }
                else {
                    return true;
                }
            }
        } );

        return router;
    }

    _addRoutes ( routes ) {
        const router = this.router;

        if ( Array.isArray( routes ) ) {
            for ( const route of routes ) {
                this.#prepareRoute( route, false );

                router.addRoute( route );
            }
        }
        else {
            for ( const type of [ "public", "private" ] ) {
                if ( !routes[ type ] ) continue;

                for ( const route of routes[ type ] ) {
                    this.#prepareRoute( route, type === "private" );

                    router.addRoute( route );
                }
            }
        }
    }

    _onDeviceReady () {
        this.#deviceReady = true;

        window.onbeforeunload = this._onDeviceUnload.bind( this );

        // register cordova events, https://cordova.apache.org/docs/en/latest/cordova/events/events.html
        if ( this.isCordova ) {
            document.addEventListener( "pause", e => this.emit( "device/pause" ) );
            document.addEventListener( "resume", e => this.emit( "device/resume" ) );
            document.addEventListener( "backbutton", e => this.emit( "device/back-button" ) );
            document.addEventListener( "menubutton", e => this.emit( "device/menu-button" ) );
            document.addEventListener( "searchbutton", e => this.emit( "device/search-button" ) );
            document.addEventListener( "startcallbutton", e => this.emit( "device/start-call-button" ) );
            document.addEventListener( "endcallbutton", e => this.emit( "device/end-call-button" ) );
            document.addEventListener( "volumedownbutton", e => this.emit( "device/volume-down-button" ) );
            document.addEventListener( "volumeupbutton", e => this.emit( "device/volume-up-button" ) );
            document.addEventListener( "activated", e => this.emit( "device/activated" ) );

            document.addEventListener( "online", e => this.emit( "device/online" ) );
            document.addEventListener( "offline", e => this.emit( "device/offline" ) );
        }
    }

    async _onConnectionError ( res ) {
        if ( res ) this.utils.toast( res );

        return this.utils.alert( l10n( "Unable to connect to the API server. Check that you have an internet connection." ), {
            "title": l10n( "Connection error" ),
        } );
    }

    async _onSignout ( res ) {
        if ( res ) this.utils.toast( res );

        await this.utils.alert( l10n( "Your session was terminated on the API server." ), {
            "title": l10n( "Session closed" ),
        } );

        this.mask();
    }

    // NOTE: return true to prevent app unload, e.returnValue = true;
    _onDeviceUnload ( e ) {}

    async _onAuthentication () {}

    async _onAuthorization () {
        return false;
    }

    async _onAccessDenied () {}

    // private
    async #googleFedcm ( emailHint ) {
        let credential;

        try {
            credential = await navigator.credentials.get( {
                "identity": {
                    "mode": "active",
                    "providers": [
                        {
                            "configURL": GOOGLE_FEDCM_CONFIG_URL,
                            "clientId": this.settings.oauthGoogleClientId,
                            "fields": [ "name", "email", "picture" ],
                            "params": {
                                "response_type": "id_token",
                                "scope": "email profile openid",
                                "nonce": Uuid.v4(),
                                "ss_domain": globalThis.location.origin,
                            },
                            ...( emailHint && { "loginHint": emailHint } ),
                        },
                    ],
                },
                "mediation": "required",
            } );
        }
        catch {
            return result( [ 400, l10n( "Authorization cancelled" ) ] );
        }

        let token = credential?.token;

        // token can be a JWT or a JSON envelope
        if ( typeof token === "string" && token.startsWith( "{" ) ) token = JSON.parse( token );

        if ( typeof token !== "string" ) token = token?.id_token;

        if ( !token ) return result( [ 400, l10n( "Authorization cancelled" ) ] );

        return result( 200, {
            "oauth_provider": "google",
            "oauth_id_token": token,
        } );
    }

    async #oauth ( oauthProvider, emailHint ) {

        // use browser native dialog, if supported
        if ( oauthProvider === "google" && globalThis.IdentityCredential && !this.isCordova && !this.telegram ) {
            return this.#googleFedcm( emailHint );
        }

        // close pending oauth
        if ( this.#oauthWindow ) {
            if ( !this.#oauthWindow.closed ) this.#oauthWindow.close();

            this.#oauthWindow = null;
        }

        const oauthUrl = new URL( globalThis.location.href );
        oauthUrl.pathname = "/oauth";
        oauthUrl.search = "";
        oauthUrl.hash = "";

        const state = Uuid.v4();

        var providerUrl;

        // google, https://developers.google.com/identity/protocols/oauth2/web-server#creatingclient
        if ( oauthProvider === "google" ) {
            providerUrl = new URL( "https://accounts.google.com/o/oauth2/auth" );

            providerUrl.searchParams.set( "state", state );
            providerUrl.searchParams.set( "client_id", this.settings.oauthGoogleClientId );
            providerUrl.searchParams.set( "redirect_uri", oauthUrl.href );

            if ( emailHint ) providerUrl.searchParams.set( "login_hint", emailHint );

            providerUrl.searchParams.set( "response_type", "code" );

            providerUrl.searchParams.set(
                "scope",
                [

                    // https://developers.google.com/identity/protocols/oauth2/scopes
                    "https://www.googleapis.com/auth/userinfo.email", // access email
                    "https://www.googleapis.com/auth/userinfo.profile", // access profile
                ].join( " " )
            );
        }

        // github, https://docs.github.com/en/developers/apps/building-oauth-apps/authorizing-oauth-apps
        else if ( oauthProvider === "github" ) {
            providerUrl = new URL( "https://github.com/login/oauth/authorize" );

            providerUrl.searchParams.set( "state", state );
            providerUrl.searchParams.set( "client_id", this.settings.oauthGithubClientId );
            providerUrl.searchParams.set( "redirect_uri", oauthUrl.href );

            // NOTE github displays useless permissions request
            // if ( emailHint ) providerUrl.searchParams.set( "login", emailHint );

            providerUrl.searchParams.set(
                "scope",
                [

                    //
                    "user:email", // access email
                ].join( " " )
            );
        }

        if ( !providerUrl ) return result( [ 400, l10n( "Authorization provider is not supported" ) ] );

        const oauthWindow = window.open( oauthUrl, "_blank", "toolbar=no, menubar=no, width=600, height=700" );

        if ( !oauthWindow ) return result( [ 400, l10n( "Unable to open authorization window" ) ] );

        this.#oauthWindow = oauthWindow;

        oauthWindow.focus();

        const abortController = new AbortController();

        const params = await new Promise( resolve => {
            const finish = value => {
                    clearInterval( interval );

                    // remove all listeners
                    abortController.abort();

                    if ( !oauthWindow.closed ) oauthWindow.close();

                    resolve( value );
                },
                interval = setInterval( () => {
                    if ( oauthWindow.closed ) finish( false );
                }, 300 );

            window.addEventListener(
                "message",
                e => {
                    if ( e.source !== oauthWindow ) return;

                    if ( e.data?.action === "begin" ) {
                        oauthWindow.postMessage( { "providerUrl": providerUrl.href } );
                    }
                    else if ( e.data?.action === "end" ) {
                        finish( e.data?.params
                            ? new URLSearchParams( e.data.params )
                            : false );
                    }
                    else {
                        finish( false );
                    }
                },
                { "signal": abortController.signal }
            );

            // the oauth window can not close itself while it is on the provider page, so close it when the opener is unloaded or reloaded
            window.addEventListener( "pagehide", () => finish( false ), { "signal": abortController.signal } );
        } );

        if ( !params ) return result( [ 400, l10n( "Authorization cancelled" ) ] );

        if ( !params.get( "code" ) ) return result( [ 400, l10n( "Authorization cancelled" ) ] );

        if ( params.get( "state" ) !== state ) return result( [ 400, l10n( "Authorization cancelled" ) ] );

        return result( 200, {
            "oauth_provider": oauthProvider,
            "oauth_code": params.get( "code" ),
            "oauth_redirect_url": oauthUrl.href,
        } );
    }

    async #signOut ( { res, showAlert, doSignout } = {} ) {
        if ( this.#signingOut ) return;

        this.#signingOut = true;

        if ( showAlert ) await this._onSignout( res );

        // disable push notifications
        await this.#notifications.disablePushNotifications( false );

        // telegram
        if ( this.telegram ) {
            this.telegram.close();
        }

        // api
        else {

            // sign out
            if ( doSignout ) await this.#api.call( "session/sign-out" );

            // drop api token
            globalThis.localStorage.removeItem( API_TOKEN_KEY );

            // reload
            await this.reload();
        }
    }

    async #onAuthorization () {
        if ( !this.#authorizationMutex.tryLock() ) return this.#authorizationMutex.wait();

        const res = await this._onAuthorization();

        this.#authorizationMutex.unlock( res );

        return res;
    }

    async #onAccessDenied () {
        if ( !this.#accessDeniedMutex.tryLock() ) return;

        await this._onAccessDenied();

        this.#accessDeniedMutex.unlock();
    }

    #prepareRoute ( route, isPrivate ) {
        route.meta ||= {};
        route.meta.private = isPrivate;

        if ( route.children ) {
            for ( const children of route.children ) {
                this.#prepareRoute( children, isPrivate );
            }
        }
    }
}
