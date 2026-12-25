<template>
    <component :is="'router-view'" v-if="ready"/>

    <slot v-else name="skeleton"/>
</template>

<script>
export default {
    data () {
        return {
            "ready": false,
        };
    },

    mounted () {
        this._ready();
    },

    "methods": {

        // public
        mask () {},

        unmask () {},

        // protected
        async _ready () {
            this.mask();

            await this.$app.initSession();

            // start router
            this.$.appContext.app.use( this.$app.router );

            await this.$router.isReady();

            this.ready = true;

            this.unmask();
        },
    },
};
</script>
