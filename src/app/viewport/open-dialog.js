import { createVNode as createVnode, render } from "vue";

const hasSymbol = typeof Symbol === "function" && typeof Symbol.toStringTag === "symbol";

function isEsModule ( obj ) {
    return obj.__esModule || ( hasSymbol && obj[ Symbol.toStringTag ] === "Module" );
}

async function loadComponent ( component ) {

    // vue3 async component
    if ( component.name === "AsyncComponentWrapper" ) return component.__asyncLoader();

    if ( typeof component === "function" ) {
        component = await component();
    }
    else if ( component instanceof Promise ) {
        component = await component;
    }
    else {
        return component;
    }

    return isEsModule( component )
        ? component.default
        : component;
}

function appendToElement ( nodes, appendTo = document.body ) {
    appendTo.append( ...nodes );
}

export let openDialog;

export function installOpenDialog ( app, { append = appendToElement, connect } = {} ) {

    /*
     * $openDialog(component, { appendTo, props })
     * component: required, the component to be created/mounted
     * appendTo: the element to mount the component into, defaults to document.body
     * props: props to be passed onto the component, this can include HTML attributes like id or class, and event listeners, e.g. onSave
     *
     * returns vue component instance
     * instance.$close( result ): closes the dialog and unmounts the component
     * instance.$isClosed: true after the dialog is closed
     * instance.$waitClose(): returns promise, resolved with the result passed to $close(), undefined if the dialog was closed by other means, resolved immediately if the dialog is already closed
     */
    openDialog = async function ( component, { appendTo, props } = {} ) {
        const vnode = createVnode( await loadComponent( component ), props ),
            container = document.createElement( "div" );

        // link vnode to the current app context
        if ( app?._context ) vnode.appContext = app._context;

        render( vnode, container );

        append( [ ...container.childNodes ], appendTo, vnode.el );

        let resolveClosed,
            closed = false;

        const closedPromise = new Promise( resolve => ( resolveClosed = resolve ) ),
            instance = vnode.component.proxy;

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

            connection?.destroy();

            // vue removes the element from its actual parent
            render( null, container );

            resolveClosed( result );
        };

        const connection = connect?.( vnode.el, instance );

        await connection?.ready;

        return instance;
    };

    app.config.globalProperties.$openDialog = openDialog;
}

export default {
    install ( app ) {
        installOpenDialog( app );
    },
};
