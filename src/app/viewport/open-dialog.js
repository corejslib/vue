import { createVNode as createVnode, render } from "vue";

const hasSymbol = typeof Symbol === "function" && typeof Symbol.toStringTag === "symbol";

function isEsModule ( obj ) {
    return obj.__esModule || ( hasSymbol && obj[ Symbol.toStringTag ] === "Module" );
}

// $openDialog for usage outside of components
export let mountDialog;

export default {
    install ( app, options ) {

        /*
         * $openDialog(component, { appendTo, props })
         * component: required, the component to be created/mounted
         * appendTo: the element or ext component to mount the component into, defaults to Ext.Viewport for floated EXT-DIALOG, otherwise to document.body
         * props: props to be passed onto the component, this can include HTML attributes like id or class, and event listeners, e.g. onSave
         *
         * returns vue component instance
         * instance.$close( result ): closes the dialog, unmounts the component and destroys the related ext component
         * instance.$isClosed: true after the dialog is closed
         * instance.$waitClose(): returns promise, resolved with the result passed to $close(), undefined if the dialog was closed by other means, resolved immediately if the dialog is already closed
         * instance.ext: the related ext component, only for EXT-* root elements
         */
        app.config.globalProperties.$openDialog = async function ( component, { appendTo, props } = {} ) {

            // vue3 function component
            if ( typeof component === "function" ) {
                component = await component();

                if ( isEsModule( component ) ) component = component.default;
            }
            else if ( component instanceof Promise ) {
                component = await component;

                if ( isEsModule( component ) ) component = component.default;
            }

            // vue3 async component
            else if ( component.name === "AsyncComponentWrapper" ) {
                component = await component.__asyncLoader();
            }

            // create vnode
            const vnode = createVnode( component, props );

            // link vnode to the current app context
            if ( app?._context ) vnode.appContext = app._context;

            const container = document.createElement( "div" );

            render( vnode, container );

            // define target element
            if ( !appendTo ) {

                // mount floated ext dialogs to the Ext.Viewport by default
                if ( vnode.el.tagName === "EXT-DIALOG" ) {
                    if ( vnode.el.getAttribute( "floated" ) !== "false" ) appendTo = Ext.Viewport;
                }

                appendTo ||= document.body;
            }

            // append to the dom
            if ( globalThis.Ext && appendTo instanceof Ext.Component ) {
                appendTo.el.dom.append( vnode.el );
            }
            else {
                appendTo.append( vnode.el );
            }

            let ext,
                resolveReady,
                resolveClosed,
                closed = false;

            const closedPromise = new Promise( resolve => ( resolveClosed = resolve ) );

            const instance = vnode.component.proxy;

            instance.$waitClose = () => closedPromise;

            Object.defineProperty( instance, "$isClosed", {
                "configurable": true,
                get () {
                    return closed;
                },
            } );

            instance.$close = result => {
                if ( closed ) return;

                closed = true;

                if ( ext && !ext.destroyed && !ext.destroying ) ext.destroy();

                // vue removes the element from its actual parent
                render( null, container );

                resolveReady?.();
                resolveClosed( result );
            };

            if ( vnode.el.tagName?.startsWith( "EXT-" ) ) {
                return new Promise( resolve => {
                    resolveReady = () => resolve( instance );

                    vnode.el.addEventListener(
                        "ready",
                        e => {
                            ext = e.detail.cmp;

                            // ext is destroyed
                            if ( ext.destroyed ) {
                                instance.$close();
                            }
                            else {
                                instance.ext = ext;

                                // unmount after ext has finished destroying itself
                                ext.on( "destroy", () => queueMicrotask( () => instance.$close() ), null, { "single": true } );
                            }

                            resolve( instance );
                        },
                        { "once": true }
                    );
                } );
            }
            else {
                return instance;
            }
        };

        mountDialog = app.config.globalProperties.$openDialog;
    },
};
