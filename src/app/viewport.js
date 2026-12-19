import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import Viewport from "@/viewport.vue";
import mount from "#src/app/viewport/mount";

const DEFAULT_MOUNT_SELECTOR = "#app";

export default class {
    #app;
    #vue;
    #router;

    constructor ( app ) {
        this.#app = app;
    }

    // properties
    get app () {
        return this.#app;
    }

    get vue () {
        return this.#vue;
    }

    get router () {
        return this.#router;
    }

    // public
    async init () {}

    mount ( selector ) {
        if ( this.#vue ) throw new Error( "Vue app is already mounted" );

        const vue = this._createVauApp();

        this.#vue = vue.mount( selector || DEFAULT_MOUNT_SELECTOR );
    }

    mask () {
        this.#vue?.mask();
    }

    unmask () {
        this.#vue?.unmask();
    }

    // protected
    _createRouter ( routes ) {
        return createRouter( {
            "history": createWebHistory(),
            routes,
        } );
    }

    _createVauApp () {
        const vue = createApp( Viewport );

        vue.config.globalProperties.$app = this.#app;

        // locale
        vue.config.globalProperties.msgid = msgid;
        vue.config.globalProperties.l10n = l10n;
        vue.config.globalProperties.l10nt = l10nt;

        vue.config.globalProperties.$api = this.#app.api;

        vue.config.globalProperties.$utils = this.#app.utils;
        vue.config.globalProperties.$toast = this.#app.utils.toast;

        // router
        this.#router = this._createRouter();
        vue.use( this.#router );

        vue.use( mount );

        return vue;
    }
}
