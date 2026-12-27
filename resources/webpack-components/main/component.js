import WebpackComponent from "@corejslib/webpack/webpack-components/web";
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

    // public
    getDefinePluginOptions () {
        return {
            ...super.getDefinePluginOptions(),

            // https://vuejs.org/api/compile-time-flags.html
            "__VUE_OPTIONS_API__": "true",
            "__VUE_PROD_DEVTOOLS__": "false",
            "__VUE_PROD_HYDRATION_MISMATCH_DETAILS__": "false",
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

    _buildWebpackConfig () {
        const config = super._buildWebpackConfig();

        config.resolve.extensions.push( ".vue" );

        config.module.rules.push(

            // vue
            {
                "test": /\.vue$/v,
                "use": [
                    {
                        "loader": "vue-loader",
                        "options": {

                            // XXX "babelParserPlugins": ["jsx", "classProperties", "decorators-legacy"],
                            "compilerOptions": {
                                "isCustomElement": tag => tag.startsWith( "ext-" ),
                            },
                        },
                    },
                    {
                        "loader": "webpack-preprocessor-loader",
                        "options": this.webpackPreprocessorOptions,
                    },
                ],
            }
        );

        config.plugins.push( new VueLoaderPlugin() );

        return config;
    }
}
