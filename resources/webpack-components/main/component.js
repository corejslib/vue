import WebpackComponent from "@corejslib/webpack/webpack-components/web";

export default class extends WebpackComponent {

    // static
    static get location () {
        return import.meta.dirname;
    }

    // properties
    get webpackResolveAlias () {
        return {
            ...super.webpackResolveAlias,
            "vue$": "vue/dist/vue.runtime.esm-bundler.js",
            "#vue": "@corejslib/vue",
            "#app$": "@corejslib/vue/app-instance",
        };
    }

    // public
    validateEnv ( env ) {
        const errors = super.validateEnv( env );
        if ( errors ) return errors;

        if ( env.config.defaultLocale && !env.config.locales.includes( env.config.defaultLocale ) ) {
            return [ "Default locale is not valid" ];
        }

        return errors;
    }
}
