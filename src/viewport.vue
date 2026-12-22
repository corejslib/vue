<template>
    <router-view v-if="ready"/>
</template>

<script>
export default {
    data () {
        return {
            "ready": false,
        };
    },

    "methods": {
        async _ready ( e ) {
            this.$app.mask();

            await this.$app.initSession();

            // start router
            this.$.appContext.app.use( this.$app.router );

            await this.$router.isReady();

            this.ready = true;

            this.$app.unmask();
        },

        mask () {},

        unmask () {},
    },
};
</script>
