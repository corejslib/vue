import WebpackComponent from "@corejslib/webpack/webpack-components/web";
import VueComponentsPlugin from "unplugin-vue-components/webpack";
import { VueLoaderPlugin } from "vue-loader";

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

    // protected
    _validateEnv ( env ) {
        const errors = super._validateEnv( env );
        if ( errors ) return errors;

        if ( env.config.defaultLocale && !env.config.locales.includes( env.config.defaultLocale ) ) {
            return [ "Default locale is not valid" ];
        }

        return errors;
    }

    async _buildWebpackConfig () {
        const config = await super._buildWebpackConfig();

        config.resolve.extensions.push( ".vue" );

        config.module.rules.push(

            // vue
            this._getVueRule()
        );

        config.plugins.push(

            // vue
            this._getVueLoaderPlugin()
        );

        return config;
    }

    _getVueRule () {
        return {
            "test": /\.vue$/v,
            "use": [

                //
                this._getVueLoader(),
                this._getPreprocessorLoader(),
            ],
        };
    }

    _getVueLoader () {
        return {
            "loader": "vue-loader",
            "options": this._getVueLoaderOptions(),
        };
    }

    _getVueLoaderOptions () {
        return {};
    }

    _getDefinePluginOptions () {
        return {
            ...super._getDefinePluginOptions(),

            // https://vuejs.org/api/compile-time-flags.html
            "__VUE_OPTIONS_API__": "true",
            "__VUE_PROD_DEVTOOLS__": "false",
            "__VUE_PROD_HYDRATION_MISMATCH_DETAILS__": "false",
        };
    }

    _getVueLoaderPlugin () {
        return new VueLoaderPlugin( this._getVueLoaderPluginOptions() );
    }

    _getVueLoaderPluginOptions () {
        return {};
    }

    _getVueComponentsPlugin () {
        return VueComponentsPlugin( this._getVueComponentsPluginOptions() );
    }

    _getVueComponentsPluginOptions () {
        return {};
    }
}
